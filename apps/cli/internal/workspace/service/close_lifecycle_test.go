package service

import (
	"os"
	"testing"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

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

	if err := closeAndCleanUp(svc, workspace.CloseCommand{WorkspaceID: "ws-1"}); err != nil {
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

	if err := closeAndCleanUp(svc, workspace.CloseCommand{WorkspaceID: "ws-1"}); err != nil {
		t.Fatalf("close workspace with non-git path: %v", err)
	}
	if _, ok := svc.deps.Registry.Get("ws-1"); ok {
		t.Fatal("expected workspace removed from memory after close")
	}
	if _, err := os.Stat(workspacePath); err != nil {
		t.Fatalf("expected leftover directory to remain after close: %v", err)
	}
}
