package chat

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func TestBuildTaskRunTerminalTitle(t *testing.T) {
	tests := []struct {
		name      string
		prompt    string
		agentKind string
		want      string
	}{
		{
			name:      "uses prompt when present",
			prompt:    "investigate bug",
			agentKind: "opencode",
			want:      "Task: investigate bug",
		},
		{
			name:      "falls back to agent kind",
			prompt:    "   ",
			agentKind: "claude",
			want:      "Task Run - claude",
		},
		{
			name:      "truncates long prompts",
			prompt:    "1234567890123456789012345678901234567890-extra",
			agentKind: "opencode",
			want:      "Task: 1234567890123456789012345678901234567890",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := buildTaskRunTerminalTitle(tt.prompt, tt.agentKind); got != tt.want {
				t.Fatalf("buildTaskRunTerminalTitle(%q, %q) = %q, want %q", tt.prompt, tt.agentKind, got, tt.want)
			}
		})
	}
}

func TestHasDesktopUI_TracksDesktopConnections(t *testing.T) {
	s := newTestHandler(t)
	if s.HasDesktopUI() {
		t.Fatal("hasDesktopUI() = true before any desktop connection")
	}

	registerTestDesktopConn(s)
	if !s.HasDesktopUI() {
		t.Fatal("hasDesktopUI() = false with a registered desktop connection")
	}

	s.desktopConnsMu.Lock()
	for connState := range s.desktopConns {
		delete(s.desktopConns, connState)
	}
	s.desktopConnsMu.Unlock()
	if s.HasDesktopUI() {
		t.Fatal("hasDesktopUI() = true after removing the desktop connection")
	}
}

// registerTestDesktopConn registers a fake desktop connection in the handler's
// registry, mirroring the ?client=desktop handshake path used in production.
func registerTestDesktopConn(s *Service) {
	s.desktopConnsMu.Lock()
	s.desktopConns[&rpc.Connection{}] = struct{}{}
	s.desktopConnsMu.Unlock()
}

func TestPiStart_TaskRunSessionEndedBeforeAttachFailsClosed(t *testing.T) {
	s := newTestHandler(t)

	// Simulate a task-run session whose pi process exited before any client
	// attached: the registry still holds the entry (readStdout only unregisters
	// the process manager) while agentMgr has no live session.
	s.piSessions.Register("task-ws-1", nil, nil, "task-ws-1", "ws-1", t.TempDir(), true)

	_, err := s.Start(context.Background(), nil, rpc.PiStartParams{
		SessionID:   "task-ws-1",
		TabID:       "task-ws-1",
		WorkspaceID: "ws-1",
		CWD:         t.TempDir(),
	})
	if err == nil {
		t.Fatal("expected pi.start to fail for a task run session that ended before attach")
	}
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != rpc.CodeNotFound {
		t.Fatalf("error = %v, want rpc.CodeNotFound", err)
	}

	if _, exists := s.piSessions.Get("task-ws-1"); exists {
		t.Fatal("stale task run registry entry was not removed")
	}
}

func TestAfterCreate_TaskRunUsesChatSession(t *testing.T) {
	for _, hasDesktop := range []bool{true, false} {
		t.Run(fmt.Sprintf("desktop=%t", hasDesktop), func(t *testing.T) {
			testTaskRunChatSession(t, hasDesktop)
		})
	}
}

func testTaskRunChatSession(t *testing.T, hasDesktop bool) {
	s, homeDir, markerPath := prepareTaskRunChatSession(t, hasDesktop)
	result := runTaskChatSession(t, s)
	want := workspace.TaskRunResult{Status: "started", SessionID: "task-ws-1", Title: "Task: investigate bug"}
	if result != want {
		t.Fatalf("task run result = %+v, want %+v", result, want)
	}

	// The run must be a Pi session, not a terminal session.
	if _, ok := s.deps.AgentMgr.Session("task-ws-1"); !ok {
		t.Fatal("expected pi session task-ws-1 to be active")
	}
	// The listing names the session like the completion event does.
	if state, ok := s.piSessions.Get("task-ws-1"); !ok || state.Title != "Task: investigate bug" {
		t.Fatalf("registry title = %#v, want %q", state, "Task: investigate bug")
	}
	assertTaskRunChatEnv(t, homeDir, markerPath)
}

func prepareTaskRunChatSession(t *testing.T, hasDesktop bool) (*Service, string, string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_DAEMON_WS_URL", "stale")

	// Route "pi" to a fake binary so the test never spawns the real agent.
	fakePiDir := t.TempDir()
	fakePi := filepath.Join(fakePiDir, "pi")
	markerPath := filepath.Join(homeDir, "pi-task-run-env.txt")
	fakePiScript := fmt.Sprintf(`#!/bin/sh
env > %q.tmp && mv %q.tmp %q
printf '%%s\n' "$@" > %q.tmp && mv %q.tmp %q
while IFS= read -r line; do
  printf '%%s\n' "$line" > %q.tmp && mv %q.tmp %q
  printf '%%s\n' '{"type":"session_info","name":"fake-pi-task-run"}'
done
`,
		markerPath, markerPath, markerPath,
		markerPath+".args", markerPath+".args", markerPath+".args",
		markerPath+".prompt", markerPath+".prompt", markerPath+".prompt",
	)
	if err := os.WriteFile(fakePi, []byte(fakePiScript), 0o755); err != nil {
		t.Fatalf("write fake pi binary: %v", err)
	}
	t.Setenv("PATH", fakePiDir+string(os.PathListSeparator)+os.Getenv("PATH"))

	s := newTestHandler(t)
	s.deps.DaemonWSEndpoint = "ws://127.0.0.1:4312/ws"
	s.deps.Terminals = nil // Any terminal Start or Send would panic, even if it failed.
	if hasDesktop {
		registerTestDesktopConn(s)
	}
	t.Cleanup(func() { s.cleanupTaskRunSession("task-ws-1") })

	return s, homeDir, markerPath
}

func runTaskChatSession(t *testing.T, s *Service) workspace.TaskRunResult {
	t.Helper()
	root := t.TempDir()
	return s.AfterCreate(
		workspace.CreatePlan{
			LocalCreate: &workspace.CreateRequest{
				TaskRun: &workspace.TaskRunConfig{
					AgentKind: "opencode",
					Model:     " provider/model ",
					Prompt:    "investigate bug",
				},
			},
		},
		workspace.Workspace{ID: "ws-1", Path: root, ProjectID: "project-1", OrgID: "org-1"},
	)
}

func assertTaskRunChatEnv(t *testing.T, homeDir, markerPath string) {
	t.Helper()
	env := strings.Split(waitForFileContent(t, markerPath), "\n")
	assertEnvValue(t, env, "YISHAN_WORKSPACE_ID", "ws-1")
	assertEnvValue(t, env, "YISHAN_PROJECT_ID", "project-1")
	assertEnvValue(t, env, "YISHAN_ORG_ID", "org-1")
	assertEnvValue(t, env, "YISHAN_TAB_ID", "task-ws-1")
	assertEnvValue(t, env, "YISHAN_PANE_ID", "pane-task-ws-1")
	assertEnvValue(t, env, "PI_CODING_AGENT_DIR", filepath.Join(homeDir, ".yishan", "pi", "agent"))
	assertEnvValue(t, env, "YISHAN_DAEMON_WS_URL", "ws://127.0.0.1:4312/ws")
	args := waitForFileContent(t, markerPath+".args")
	if args != "--mode\nrpc\n--name\ntask-ws-1\n--approve\n--session-id\ntask-ws-1\n--model\nprovider/model\n" {
		t.Fatalf("pi args = %q", args)
	}
	prompt := waitForFileContent(t, markerPath+".prompt")
	if strings.TrimSpace(prompt) != `{"message":"investigate bug","type":"prompt"}` {
		t.Fatalf("prompt = %q", prompt)
	}

}

func newTaskRunLifecycleTest(t *testing.T) (*Service, workspace.Workspace, string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}
	root := t.TempDir()
	t.Setenv("HOME", root)
	marker := filepath.Join(root, "commands")
	script := fmt.Sprintf(`#!/bin/sh
while IFS= read -r line; do
 printf '%%s\n' "$line" >> %q
 if [ "$line" = '{"type":"probe"}' ]; then
  cp %q %q.tmp && mv %q.tmp %q
 fi
 if [ "$line" = '{"type":"exit"}' ]; then
  exit 0
 fi
done
`, marker, marker, marker+".snapshot", marker+".snapshot", marker+".snapshot")
	if err := os.WriteFile(filepath.Join(root, "pi"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", root+string(os.PathListSeparator)+os.Getenv("PATH"))
	s := newTestHandler(t)
	t.Cleanup(func() { s.cleanupTaskRunSession("task-ws") })
	return s, workspace.Workspace{ID: "ws", Path: root, ProjectID: "project", OrgID: "org"}, marker
}

func runTaskStatus(t *testing.T, s *Service, created workspace.Workspace) string {
	t.Helper()
	result := s.AfterCreate(workspace.CreatePlan{
		LocalCreate: &workspace.CreateRequest{TaskRun: &workspace.TaskRunConfig{AgentKind: "pi", Prompt: "run"}},
	}, created)
	if result.Status == "failed" && (result.SessionID != "" || result.Title != "") {
		t.Fatalf("failed run returned chat metadata: %+v", result)
	}
	return result.Status
}

func TestAfterCreate_TaskRunFailureCleansUp(t *testing.T) {
	for _, hasDesktop := range []bool{true, false} {
		for _, failure := range []string{"start", "send"} {
			t.Run(fmt.Sprintf("desktop=%t/%s", hasDesktop, failure), func(t *testing.T) {
				s, created, _ := newTaskRunLifecycleTest(t)
				s.deps.Terminals = nil // Neither Start nor Send may be called as a fallback.
				if hasDesktop {
					registerTestDesktopConn(s)
				}
				if failure == "start" {
					created.Path = filepath.Join(created.Path, "missing")
				} else {
					s.afterProcessStart = func() {
						proc, ok := s.deps.AgentMgr.Session("task-ws")
						if !ok {
							t.Fatal("process missing before registration")
						}
						if err := proc.Close(); err != nil {
							t.Fatal(err)
						}
					}
				}
				if status := runTaskStatus(t, s, created); status != "failed" {
					t.Fatalf("status = %q", status)
				}
				assertTaskRunCleanedUp(t, s)
			})
		}
	}
}

func assertTaskRunCleanedUp(t *testing.T, s *Service) {
	t.Helper()
	if _, ok := s.deps.AgentMgr.Session("task-ws"); ok {
		t.Fatal("failed process still active")
	}
	if _, ok := s.piSessions.Get("task-ws"); ok {
		t.Fatal("failed run still registered")
	}
	if s.deps.AgentMgr.Starting("task-ws") {
		t.Fatal("start reservation leaked")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if err := s.StopWorkspaceSessions(ctx, "ws"); err != nil {
		t.Fatalf("admission/close cleanup: %v", err)
	}
}

func TestAfterCreate_TaskRunDuplicateDoesNotRestartOrSend(t *testing.T) {
	s, created, marker := newTaskRunLifecycleTest(t)
	s.deps.Terminals = nil
	starts := 0
	s.afterProcessStart = func() { starts++ }
	if status := runTaskStatus(t, s, created); status != "started" {
		t.Fatalf("first status = %q", status)
	}
	original, ok := s.deps.AgentMgr.Session("task-ws")
	if !ok {
		t.Fatal("missing original process")
	}
	if status := runTaskStatus(t, s, created); status != "failed" {
		t.Fatalf("duplicate status = %q", status)
	}
	current, ok := s.deps.AgentMgr.Session("task-ws")
	if !ok || current != original || starts != 1 {
		t.Fatal("duplicate replaced/restarted original process")
	}
	if err := current.Send([]byte(`{"type":"probe"}`)); err != nil {
		t.Fatal(err)
	}
	commands := waitForFileContent(t, marker+".snapshot")
	if strings.Count(commands, `"type":"prompt"`) != 1 {
		t.Fatalf("commands = %q", commands)
	}
	if err := s.StopWorkspaceSessions(context.Background(), created.ID); err != nil {
		t.Fatal(err)
	}
	assertTaskRunCleanedUp(t, s)
}

func TestAfterCreate_TaskRunDuplicateAfterExitDoesNotRestartOrSend(t *testing.T) {
	s, created, marker := newTaskRunLifecycleTest(t)
	s.deps.Terminals = nil
	starts := 0
	s.afterProcessStart = func() { starts++ }
	if status := runTaskStatus(t, s, created); status != "started" {
		t.Fatalf("first status = %q", status)
	}
	original, ok := s.deps.AgentMgr.Session("task-ws")
	if !ok {
		t.Fatal("missing original process")
	}
	if err := original.Send([]byte(`{"type":"exit"}`)); err != nil {
		t.Fatal(err)
	}
	waitForTaskRunProcessExit(t, s)
	registered, ok := s.piSessions.Get("task-ws")
	if !ok || !registered.TaskRun || registered.Process != original {
		t.Fatal("exited task run metadata missing")
	}
	if status := runTaskStatus(t, s, created); status != "failed" {
		t.Fatalf("duplicate after exit status = %q", status)
	}
	if _, ok := s.deps.AgentMgr.Session("task-ws"); ok || starts != 1 {
		t.Fatal("duplicate restarted exited task run")
	}
	commands := waitForFileContent(t, marker)
	if strings.Count(commands, `"type":"prompt"`) != 1 {
		t.Fatalf("commands = %q", commands)
	}
	if current, ok := s.piSessions.Get("task-ws"); !ok || current.Process != original {
		t.Fatal("duplicate replaced exited task run metadata")
	}
	if err := s.StopWorkspaceSessions(context.Background(), created.ID); err != nil {
		t.Fatal(err)
	}
	assertTaskRunCleanedUp(t, s)
}

func waitForTaskRunProcessExit(t *testing.T, s *Service) {
	t.Helper()
	deadline := time.After(5 * time.Second)
	ticker := time.NewTicker(time.Millisecond)
	defer ticker.Stop()
	for {
		if _, ok := s.deps.AgentMgr.Session("task-ws"); !ok {
			return
		}
		select {
		case <-deadline:
			t.Fatal("task run process did not exit")
		case <-ticker.C:
		}
	}
}
