package store

import (
	"testing"

	"yishan/apps/cli/internal/workspace"
)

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
