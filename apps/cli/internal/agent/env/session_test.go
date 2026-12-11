package env

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestTerminalSession_SetsTheSessionIdentity(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	got := TerminalSession([]string{"PATH=/usr/bin"}, SessionContext{
		WorkspaceID: "workspace-1",
		TabID:       "tab-1",
		PaneID:      "pane-1",
	}, "")
	joined := strings.Join(got, "\n")
	for _, expected := range []string{
		"YISHAN_WORKSPACE_ID=workspace-1",
		"YISHAN_TAB_ID=tab-1",
		"YISHAN_PANE_ID=pane-1",
		"YISHAN_NOTIFY_SCRIPT_PATH=" + filepath.Join(homeDir, ".yishan", "notify.sh"),
	} {
		if !strings.Contains(joined, expected) {
			t.Fatalf("expected %s in env, got %v", expected, got)
		}
	}
}

func TestTerminalSession_ClearsInheritedIdentityWithoutWorkspaceValues(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	got := TerminalSession([]string{
		"PATH=/usr/bin",
		"YISHAN_PROJECT_ID=stale-project",
	}, SessionContext{
		WorkspaceID: "workspace-1",
		TabID:       "tab-1",
		PaneID:      "pane-1",
	}, "")
	joined := strings.Join(got, "\n")
	for _, expected := range []string{"YISHAN_PROJECT_ID="} {
		if !strings.Contains(joined, expected) {
			t.Fatalf("expected %s in env, got %v", expected, got)
		}
	}
	for _, unexpected := range []string{"YISHAN_PROJECT_ID=stale-project"} {
		if strings.Contains(joined, unexpected) {
			t.Fatalf("unexpected inherited identity %s in env, got %v", unexpected, got)
		}
	}
}

func TestTerminalSession_OverridesAndClearsDaemonEndpoint(t *testing.T) {
	env := TerminalSession(
		[]string{"YISHAN_DAEMON_WS_URL=stale", "YISHAN_DAEMON_WS_URL=request"},
		SessionContext{}, "ws://127.0.0.1:4312/ws",
	)
	assertSingleEnvEntry(t, env, "YISHAN_DAEMON_WS_URL=ws://127.0.0.1:4312/ws")

	env = TerminalSession([]string{"YISHAN_DAEMON_WS_URL=stale"}, SessionContext{}, "")
	assertSingleEnvEntry(t, env, "YISHAN_DAEMON_WS_URL=")
}

func assertSingleEnvEntry(t *testing.T, env []string, want string) {
	t.Helper()
	count := 0
	for _, entry := range env {
		if strings.HasPrefix(entry, "YISHAN_DAEMON_WS_URL=") {
			count++
			if entry != want {
				t.Fatalf("daemon endpoint = %q, want %q", entry, want)
			}
		}
	}
	if count != 1 {
		t.Fatalf("daemon endpoint entries = %d, want 1: %v", count, env)
	}
}

func TestAutomationRun_MarksTheRunAndClearsTheHookContext(t *testing.T) {
	got := AutomationRun([]string{"YISHAN_WORKSPACE_ID=w1"}, "")
	joined := strings.Join(got, "\n")
	for _, expected := range []string{"YISHAN_AUTOMATION_RUN=1", "YISHAN_WORKSPACE_ID=\n", "YISHAN_HOOK_INGRESS_URL="} {
		if !strings.Contains(joined+"\n", expected) {
			t.Fatalf("expected %q in env, got %v", expected, got)
		}
	}
}
