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

	"yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func TestPiStart_ConnectionContextCancellationKeepsSessionAlive(t *testing.T) {
	s, conn, cwd := startDisconnectSurvivalSession(t)
	assertPiSessionSurvivesDisconnect(t, s, conn, cwd)
	assertPiStartRejectedAfterShutdown(t, s, conn, cwd)
}

func startDisconnectSurvivalSession(t *testing.T) (*Service, *rpc.Connection, string) {
	t.Helper()
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	installBlockingFakePiBinary(t)
	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatalf("mkdir cwd: %v", err)
	}
	connectionCtx, cancel := context.WithCancel(context.Background())
	conn := &rpc.Connection{}
	s := newTestHandler(t)
	_, err := s.callAgentRPCForTest(connectionCtx, conn, rpc.MethodPiStart, mustMarshalJSON(t, map[string]any{
		"sessionId": "session-survives-disconnect", "tabId": "tab-1", "workspaceId": "workspace-1", "cwd": cwd,
	}))
	if err != nil {
		t.Fatalf("dispatchPi start: %v", err)
	}
	cancel()
	return s, conn, cwd
}

func assertPiSessionSurvivesDisconnect(t *testing.T, s *Service, conn *rpc.Connection, cwd string) {
	t.Helper()
	session, exists := s.deps.AgentMgr.Session("session-survives-disconnect")
	if !exists {
		t.Fatal("expected pi session to remain active after its WebSocket context was cancelled")
	}
	_, err := s.callAgentRPCForTest(
		context.Background(),
		&rpc.Connection{},
		rpc.MethodPiAttach,
		mustMarshalJSON(t, map[string]any{"sessionId": "session-survives-disconnect", "tabId": "tab-reconnected"}),
	)
	if err != nil {
		t.Fatalf("dispatchPi attach after reconnect: %v", err)
	}
	s.Shutdown()
	if _, exists := s.deps.AgentMgr.Session(session.ID()); exists {
		t.Fatal("pi session remained active after daemon shutdown")
	}
}

func assertPiStartRejectedAfterShutdown(t *testing.T, s *Service, conn *rpc.Connection, cwd string) {
	t.Helper()
	_, err := s.callAgentRPCForTest(context.Background(), conn, rpc.MethodPiStart, mustMarshalJSON(t, map[string]any{
		"sessionId": "session-after-shutdown", "tabId": "tab-2", "workspaceId": "workspace-1", "cwd": cwd,
	}))
	if err == nil {
		t.Fatal("expected pi start to be rejected after daemon shutdown")
	}
}

func TestPiStart_ReturnsSessionExistsRPCCode(t *testing.T) {
	s, conn, cwd := newPiStartService(t)
	startPiSession(t, s, conn, "session-exists", "tab-1", "workspace-1", cwd)
	defer stopPiForAttachTest(t, s, conn, "session-exists")

	_, err := s.callAgentRPCForTest(context.Background(), conn, rpc.MethodPiStart, mustMarshalJSON(t, map[string]any{
		"sessionId": "session-exists", "tabId": "tab-2", "workspaceId": "workspace-1", "cwd": cwd,
	}))
	assertSessionExistsRPCError(t, err)
}

func assertSessionExistsRPCError(t *testing.T, err error) {
	t.Helper()
	if err == nil {
		t.Fatal("expected duplicate session error")
	}
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) {
		t.Fatalf("expected rpc error, got %T", err)
	}
	if rpcErr.Code != rpc.CodeSessionExists {
		t.Fatalf("expected rpc code %d, got %d", rpc.CodeSessionExists, rpcErr.Code)
	}
}

func TestPiStart_OverridesLegacyAgentDirEnv(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	legacyAgentDir := filepath.Join(homeDir, ".yishan")
	t.Setenv(home.PiAgentDirEnvKey, legacyAgentDir)

	markerPath := filepath.Join(homeDir, "pi-agent-dir.txt")
	installFakePiBinary(t, markerPath)

	s := newTestHandler(t)
	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatalf("mkdir cwd: %v", err)
	}

	connState := &rpc.Connection{}
	_, err := s.callAgentRPCForTest(
		context.Background(),
		connState,
		rpc.MethodPiStart,
		mustMarshalJSON(t, map[string]any{
			"sessionId":   "session-1",
			"tabId":       "tab-1",
			"workspaceId": "workspace-1",
			"cwd":         cwd,
		}),
	)
	if err != nil {
		t.Fatalf("dispatchPi: %v", err)
	}

	got := waitForFileContent(t, markerPath)
	want := filepath.Join(homeDir, ".yishan", "pi", "agent")
	if got != want {
		t.Fatalf("PI_CODING_AGENT_DIR = %q, want %q", got, want)
	}
	if got == legacyAgentDir {
		t.Fatalf("expected managed pi agent dir to override legacy dir %q", legacyAgentDir)
	}
}

func TestPiStart_InjectsAuthoritativeWorkspaceIdentityEnv(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	t.Setenv("YISHAN_PROJECT_ID", "forged-project")
	t.Setenv("YISHAN_ORG_ID", "forged-org")

	markerPath := filepath.Join(homeDir, "pi-env.txt")
	fakePiDir := t.TempDir()
	fakePi := filepath.Join(fakePiDir, "pi")
	fakePiScript := fmt.Sprintf(
		"#!/bin/sh\nenv > %q.tmp && mv %q.tmp %q\nIFS= read -r _ || exit 0\n",
		markerPath,
		markerPath,
		markerPath,
	)
	if err := os.WriteFile(fakePi, []byte(fakePiScript), 0o755); err != nil {
		t.Fatalf("write fake pi binary: %v", err)
	}
	t.Setenv("PATH", fakePiDir+string(os.PathListSeparator)+os.Getenv("PATH"))

	s := newTestHandler(t)
	s.deps.Workspace = testWorkspaceResolver(func(workspaceID string) (workspace.Workspace, error) {
		if workspaceID != "workspace-1" {
			return workspace.Workspace{}, rpc.NewError(rpc.CodeNotFound, "workspace not found")
		}
		return workspace.Workspace{ID: workspaceID, ProjectID: "project-from-daemon", OrgID: "org-from-daemon"}, nil
	})
	cwd := filepath.Join(homeDir, "worktrees", "pi-project")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatalf("mkdir cwd: %v", err)
	}

	startPiIdentityEnvSession(t, s, cwd)
	assertPiIdentityEnv(t, markerPath, homeDir)
}

func startPiIdentityEnvSession(t *testing.T, s *Service, cwd string) {
	t.Helper()
	conn := &rpc.Connection{}
	_, err := s.callAgentRPCForTest(context.Background(), conn, rpc.MethodPiStart, mustMarshalJSON(t, map[string]any{
		"sessionId":   "session-identity-env",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"workspaceId": "workspace-1",
		"cwd":         cwd,
	}))
	if err != nil {
		t.Fatalf("dispatchPi start: %v", err)
	}
	t.Cleanup(func() { stopPiForAttachTest(t, s, conn, "session-identity-env") })
}

func assertPiIdentityEnv(t *testing.T, markerPath, homeDir string) {
	t.Helper()
	env := strings.Split(waitForFileContent(t, markerPath), "\n")
	assertEnvValue(t, env, "YISHAN_WORKSPACE_ID", "workspace-1")
	assertEnvValue(t, env, "YISHAN_PROJECT_ID", "project-from-daemon")
	assertEnvValue(t, env, "YISHAN_ORG_ID", "org-from-daemon")
	assertEnvValue(t, env, "YISHAN_TAB_ID", "tab-1")
	assertEnvValue(t, env, "YISHAN_PANE_ID", "pane-1")
	assertEnvValue(t, env, home.PiAgentDirEnvKey, filepath.Join(homeDir, ".yishan", "pi", "agent"))
}

func TestPiStart_RejectsUnknownWorkspace(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")
	installBlockingFakePiBinary(t)

	s := newTestHandler(t)
	s.deps.Workspace = testWorkspaceResolver(func(string) (workspace.Workspace, error) {
		return workspace.Workspace{}, rpc.NewError(rpc.CodeNotFound, "workspace not found")
	})
	cwd := filepath.Join(homeDir, "worktrees", "unknown")
	if err := os.MkdirAll(cwd, 0o755); err != nil {
		t.Fatalf("mkdir cwd: %v", err)
	}

	_, err := s.Start(context.Background(), &rpc.Connection{}, rpc.PiStartParams{
		SessionID:   "session-unknown-workspace",
		TabID:       "tab-1",
		WorkspaceID: "unknown-workspace",
		CWD:         cwd,
	})
	if err == nil {
		t.Fatal("expected pi.start to reject an unknown workspace")
	}
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != rpc.CodeNotFound {
		t.Fatalf("error = %v, want rpc.CodeNotFound", err)
	}
	if _, exists := s.deps.AgentMgr.Session("session-unknown-workspace"); exists {
		t.Fatal("pi.start started a session for an unknown workspace")
	}
}

func TestPiStart_OverridesAndClearsDaemonWSEndpointForStartAndResume(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell script test is unix-only")
	}

	for _, test := range []struct {
		name     string
		resume   bool
		endpoint string
		want     string
	}{
		{name: "start overrides inherited value", endpoint: "ws://127.0.0.1:4312/ws", want: "ws://127.0.0.1:4312/ws"},
		{
			name:     "resume overrides inherited value",
			resume:   true,
			endpoint: "ws://127.0.0.1:4312/ws",
			want:     "ws://127.0.0.1:4312/ws",
		},
		{name: "start clears unavailable value", endpoint: "", want: ""},
		{name: "resume clears unavailable value", resume: true, endpoint: "", want: ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			homeDir := t.TempDir()
			t.Setenv("HOME", homeDir)
			t.Setenv("YISHAN_HOME", "")
			t.Setenv("YISHAN_DAEMON_WS_URL", "stale")
			markerPath := filepath.Join(homeDir, "daemon-endpoint.txt")
			fakePiDir := t.TempDir()
			fakePi := filepath.Join(fakePiDir, "pi")
			script := fmt.Sprintf(
				"#!/bin/sh\nprintf '%%s' \"$YISHAN_DAEMON_WS_URL\" > %q.tmp && mv %q.tmp %q\n",
				markerPath, markerPath, markerPath,
			)
			if err := os.WriteFile(fakePi, []byte(script), 0o755); err != nil {
				t.Fatalf("write fake pi: %v", err)
			}
			t.Setenv("PATH", fakePiDir+string(os.PathListSeparator)+os.Getenv("PATH"))

			s := newTestHandler(t)
			s.deps.DaemonWSEndpoint = test.endpoint
			cwd := t.TempDir()
			_, err := s.callAgentRPCForTest(
				context.Background(),
				&rpc.Connection{},
				rpc.MethodPiStart,
				mustMarshalJSON(t, map[string]any{
					"sessionId":   "session-daemon-endpoint",
					"tabId":       "tab-1",
					"workspaceId": "workspace-1",
					"cwd":         cwd,
					"resume":      test.resume,
				}),
			)
			if err != nil {
				t.Fatalf("pi.start: %v", err)
			}
			if got := waitForFileContent(t, markerPath); got != test.want {
				t.Fatalf("YISHAN_DAEMON_WS_URL = %q, want %q", got, test.want)
			}
		})
	}
}
