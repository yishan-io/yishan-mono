package service

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestCloseLifecycle_StopsOnlyMatchingRealAgentSession(t *testing.T) {
	installCleanupLifecyclePi(t)
	for _, closeWorkspace := range closeLifecycleCases() {
		t.Run(closeWorkspace.name, func(t *testing.T) {
			svc, agents := newTestServiceWithAgent(t, nil, "node-1")
			wireRealAgentCleanup(svc, agents)
			defer agents.Shutdown()

			matchingPath := t.TempDir()
			unrelatedPath := t.TempDir()
			openLocalWorkspace(t, svc, "matching", matchingPath)
			openLocalWorkspace(t, svc, "unrelated", unrelatedPath)
			startLifecycleAgent(t, agents, "matching-session", "matching", matchingPath)
			startLifecycleAgent(t, agents, "unrelated-session", "unrelated", unrelatedPath)

			if err := closeWorkspace.close(svc, matchingPath); err != nil {
				t.Fatalf("close workspace: %v", err)
			}
			assertLifecycleAgentStopped(t, agents, "matching-session", "matching", matchingPath)
			assertLifecycleAgentLive(t, agents, "unrelated-session", "unrelated", unrelatedPath)
		})
	}
}

type closeLifecycleCase struct {
	name  string
	close func(*Service, string) error
}

func closeLifecycleCases() []closeLifecycleCase {
	return []closeLifecycleCase{
		{name: "direct", close: closeDirectLifecycleWorkspace},
		{name: "retry", close: closeRetryLifecycleWorkspace},
	}
}

func closeDirectLifecycleWorkspace(svc *Service, _ string) error {
	_, err := svc.CloseLocal(context.Background(), workspace.CloseCommand{WorkspaceID: "matching"})
	return err
}

func closeRetryLifecycleWorkspace(svc *Service, path string) error {
	if err := svc.RetryClose(
		context.Background(),
		workspacestore.PendingCleanup{WorkspaceID: "matching", Path: path},
	); err != nil {
		return err
	}
	_, err := svc.GetWorkspace("matching")
	if err == nil {
		return errors.New("retry close retained workspace runtime")
	}
	return nil
}

func wireRealAgentCleanup(svc *Service, agents *nodeagent.Service) {
	svc.SetAgentCleanupLifecycle(func(ctx context.Context, workspaceID string) (AgentCleanup, error) {
		handle, err := agents.BeginWorkspaceAgentCleanup(ctx, workspaceID)
		return testAgentCleanup{
			abort:  func() { agents.AbortWorkspaceAgentCleanup(handle) },
			commit: func() { agents.CommitWorkspaceAgentCleanup(handle) },
		}, err
	})
}

func startLifecycleAgent(t *testing.T, agents *nodeagent.Service, sessionID string, workspaceID string, path string) {
	t.Helper()
	_, err := agents.Start(context.Background(), &rpc.Connection{}, rpc.PiStartParams{
		SessionID: sessionID, TabID: sessionID, WorkspaceID: workspaceID, CWD: path,
	})
	if err != nil {
		t.Fatalf("start %s: %v", sessionID, err)
	}
}

func assertLifecycleAgentStopped(
	t *testing.T,
	agents *nodeagent.Service,
	sessionID string,
	workspaceID string,
	path string,
) {
	t.Helper()
	_, err := agents.Attach(context.Background(), &rpc.Connection{}, rpc.PiAttachParams{
		SessionID: sessionID, TabID: sessionID, WorkspaceID: workspaceID, CWD: path,
	})
	if err == nil {
		t.Fatalf("matching agent %q remains attachable after close", sessionID)
	}
}

func assertLifecycleAgentLive(
	t *testing.T,
	agents *nodeagent.Service,
	sessionID string,
	workspaceID string,
	path string,
) {
	t.Helper()
	_, err := agents.Attach(context.Background(), &rpc.Connection{}, rpc.PiAttachParams{
		SessionID: sessionID, TabID: sessionID, WorkspaceID: workspaceID, CWD: path,
	})
	if err != nil {
		t.Fatalf("unrelated agent %q was stopped: %v", sessionID, err)
	}
}

func installCleanupLifecyclePi(t *testing.T) {
	t.Helper()
	binDir := t.TempDir()
	piPath := filepath.Join(binDir, "pi")
	if err := os.WriteFile(piPath, []byte("#!/bin/sh\nexec sleep 30\n"), 0o755); err != nil {
		t.Fatalf("write fake pi: %v", err)
	}
	t.Setenv("PATH", fmt.Sprintf("%s%c%s", binDir, os.PathListSeparator, os.Getenv("PATH")))
}

func TestCloseLocal_ReplacedPathWithFileSucceeds(t *testing.T) {
	svc := New(Deps{Registry: instance.NewRegistry(), Terminals: terminal.NewManager()})
	workspacePath := t.TempDir()
	if _, err := svc.Open(workspace.OpenRequest{ID: "ws-1", Path: workspacePath}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if err := os.RemoveAll(workspacePath); err != nil {
		t.Fatalf("remove workspace path: %v", err)
	}
	if err := os.WriteFile(workspacePath, []byte("x"), 0o600); err != nil {
		t.Fatalf("replace path with file: %v", err)
	}

	if _, err := svc.CloseLocal(context.Background(), workspace.CloseCommand{WorkspaceID: "ws-1"}); err != nil {
		t.Fatalf("close workspace with replaced path: %v", err)
	}
	if _, ok := svc.deps.Registry.Get("ws-1"); ok {
		t.Fatal("expected workspace removed from memory after close")
	}
}

func TestCloseLocal_NotGitRepositorySucceeds(t *testing.T) {
	svc := New(Deps{Registry: instance.NewRegistry(), Terminals: terminal.NewManager()})
	workspacePath := t.TempDir()
	if _, err := svc.Open(workspace.OpenRequest{ID: "ws-1", Path: workspacePath}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}

	if _, err := svc.CloseLocal(context.Background(), workspace.CloseCommand{WorkspaceID: "ws-1"}); err != nil {
		t.Fatalf("close workspace with non-git path: %v", err)
	}
	if _, ok := svc.deps.Registry.Get("ws-1"); ok {
		t.Fatal("expected workspace removed from memory after close")
	}
	if _, err := os.Stat(workspacePath); err != nil {
		t.Fatalf("expected leftover directory to remain after close: %v", err)
	}
}
