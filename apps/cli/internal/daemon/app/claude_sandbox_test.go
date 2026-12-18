package app

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/git"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	"yishan/apps/cli/internal/sandbox"
)

// sandboxedClaude is a fake claude that tries to write beside its workspace.
type sandboxedClaude struct {
	service            *sandbox.Service
	workspace, outside string
}

// newSandboxedClaude puts the fake on PATH and stores the write mode. It
// allows no shared folders: the test folders are in the temporary folder.
func newSandboxedClaude(t *testing.T, mode string) sandboxedClaude {
	t.Helper()
	if runtime.GOOS != "darwin" {
		t.Skip("needs macOS")
	}
	root := t.TempDir()
	fake := sandboxedClaude{workspace: filepath.Join(root, "workspace"), outside: filepath.Join(root, "outside")}
	binDir := filepath.Join(root, "bin")
	for _, dir := range []string{fake.workspace, binDir} {
		if err := os.Mkdir(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	script := "#!/bin/sh\necho in > '" + fake.workspace + "/in'\necho out > '" + fake.outside + "'\n"
	if err := os.WriteFile(filepath.Join(binDir, "claude"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")
	store := preferencestore.NewPreferences(openTestDB(t))
	value := json.RawMessage(`{"projects":{"p":{"write":{"mode":"` + mode + `"}}}}`)
	if _, err := store.Set(t.Context(), "user", "agent.sandbox", value, false); err != nil {
		t.Fatal(err)
	}
	fake.service = sandbox.NewService(sandbox.Deps{
		Preferences: store, HooksDir: git.NewClient().HooksDir, Folders: []string{},
	})
	t.Cleanup(fake.service.Close)
	return fake
}

func (c sandboxedClaude) checkWrites(t *testing.T, wantOutside bool) {
	t.Helper()
	if _, err := os.Stat(filepath.Join(c.workspace, "in")); err != nil {
		t.Errorf("the write in the workspace failed: %v", err)
	}
	if _, err := os.Stat(c.outside); (err == nil) != wantOutside {
		t.Errorf("the write outside: %v, want written = %v", err, wantOutside)
	}
}

func TestClaudeSandbox_LimitsAutomationRuns(t *testing.T) {
	for mode, wantOutside := range map[string]bool{"off": true, "record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			fake := newSandboxedClaude(t, mode)
			agents := scheduledAgents{cli: agentrun.Runner{Scheduled: true}, sandbox: fake.service}
			_, _ = agents.run(context.Background(), runagent.Request{
				AgentKind: "claude", Prompt: "p", ProjectID: "p", ProjectPath: fake.workspace,
			}) // the blocked write fails the script
			fake.checkWrites(t, wantOutside)
		})
	}
}

func TestClaudeSandbox_LimitsChats(t *testing.T) {
	for mode, wantOutside := range map[string]bool{"off": true, "record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			fake := newSandboxedClaude(t, mode)
			_, err := claudeChatLauncher("", fake.service, nil, nil)(context.Background(), nativeagentsvc.ClaudeLaunch{
				SessionID: "00000000-0000-4000-8000-000000000001", CWD: fake.workspace,
				WorkspacePath: fake.workspace, WorkspaceID: "w", ProjectID: "p",
			})
			// The fake ends without the handshake, so the open fails in every mode.
			if err == nil {
				t.Fatal("want the fake claude's exit as an error")
			}
			if blocked := strings.Contains(err.Error(), "Operation not permitted"); blocked == wantOutside {
				t.Errorf("err = %v, want it to name the blocked write: %v", err, !wantOutside)
			}
			fake.checkWrites(t, wantOutside)
		})
	}
}

func TestClaudeSandbox_DoesNotRunClaudeWithSettingsItCannotRead(t *testing.T) {
	fake := newSandboxedClaude(t, "strict")
	agents := scheduledAgents{cli: agentrun.Runner{Scheduled: true}, sandbox: fake.service}
	_, err := agents.run(context.Background(), runagent.Request{
		AgentKind: "claude", Prompt: "p", ProjectID: "p", ProjectPath: fake.workspace,
	})
	if err == nil || !strings.Contains(err.Error(), "unknown sandbox mode") {
		t.Fatalf("err = %v, want the unreadable setting", err)
	}
	if _, err := os.Stat(filepath.Join(fake.workspace, "in")); err == nil {
		t.Fatal("claude ran without the sandbox")
	}
}
