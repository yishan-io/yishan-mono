package store

import (
	"context"
	"errors"
	"testing"

	"yishan/apps/cli/internal/workspace"
)

func TestStore_ListPreservesOptionalAndEmptyFields(t *testing.T) {
	raw := openTestWorkspaceStore(t)
	ctx := context.Background()

	branch := "feature/x"
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: "/tmp/ws-1",
	}); err != nil {
		t.Fatalf("create ws-1: %v", err)
	}
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-2", Kind: "folder", Status: "closed", LocalPath: "/tmp/ws-2",
	}); err != nil {
		t.Fatalf("create ws-2: %v", err)
	}

	store := raw
	rows, err := store.List(ctx)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows = %d, want 2", len(rows))
	}

	first := rows[0]
	if first.Branch == nil || *first.Branch != "feature/x" {
		t.Fatalf("row.Branch = %v, want feature/x", first.Branch)
	}
	if first.Kind != "worktree" || first.Status != "active" {
		t.Fatalf("row = %#v", first)
	}

	second := rows[1]
	if second.Branch != nil {
		t.Fatalf("empty optional fields must stay nil, got %#v", second)
	}
	if second.Kind != "folder" || second.Status != "closed" {
		t.Fatalf("row2 = %#v", second)
	}
}

func TestStore_UpdateReturnsNotFoundSentinel(t *testing.T) {
	store := openTestWorkspaceStore(t)
	status := workspace.StatusClosed
	err := store.Update(context.Background(), "missing", workspace.RecordUpdate{Status: &status})
	if !errors.Is(err, workspace.ErrWorkspaceNotFound) {
		t.Fatalf("err = %v, want workspace.ErrWorkspaceNotFound", err)
	}
}

func TestProvisioningRow_NilBranchWhenEmpty(t *testing.T) {
	row := ProvisioningRow(workspace.Registration{
		ID: "ws-1", NodeID: "node-1", OrganizationID: "org-1", ProjectID: "project-1",
		Kind: workspace.KindWorktree, Branch: "", SourceBranch: "main",
	})
	if row.Status != "provisioning" || row.LocalPath != "" {
		t.Fatalf("row = %#v", row)
	}
	if row.Branch != nil {
		t.Fatalf("empty branch must be nil, got %v", row.Branch)
	}
	if row.SourceBranch == nil || *row.SourceBranch != "main" {
		t.Fatalf("sourceBranch = %v, want main", row.SourceBranch)
	}
	if row.Kind != "worktree" {
		t.Fatalf("kind = %q, want worktree", row.Kind)
	}
}

func TestActiveUpdate_SetsStatusAndPath(t *testing.T) {
	update := ActiveUpdate(workspace.Workspace{ID: "ws-1", Path: "/tmp/ws-1"})
	if update.Status == nil || *update.Status != "active" {
		t.Fatalf("status = %v, want active", update.Status)
	}
	if update.LocalPath == nil || *update.LocalPath != "/tmp/ws-1" {
		t.Fatalf("localPath = %v, want /tmp/ws-1", update.LocalPath)
	}
}

func TestStatusUpdate_FlipsOnlyStatus(t *testing.T) {
	closed := StatusUpdate("closed")
	if closed.Status == nil || *closed.Status != "closed" {
		t.Fatalf("status = %v, want closed", closed.Status)
	}
	if closed.LocalPath != nil || closed.Branch != nil || closed.Name != nil {
		t.Fatalf("StatusUpdate must only set status, got %#v", closed)
	}
}
