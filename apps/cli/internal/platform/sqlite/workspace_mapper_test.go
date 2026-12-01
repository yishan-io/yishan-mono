package sqlite

import (
	"testing"

	"yishan/apps/cli/internal/workspace"
)

func TestWorkspaceToDomain_PreservesRecordFields(t *testing.T) {
	branch, source, health, name := "feature/x", "main", "path-missing", "Feature X"
	record := WorkspaceToDomain(Workspace{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, SourceBranch: &source,
		LocalPath: "/tmp/ws-1", State: "error", Health: &health, Name: &name,
		CreatedAt: "2026-01-01T00:00:00Z", UpdatedAt: "2026-01-02T00:00:00Z",
	})
	want := workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: workspace.StatusActive, Branch: &branch, SourceBranch: &source,
		LocalPath: "/tmp/ws-1", State: workspace.StateError, Health: &health, Name: &name,
		CreatedAt: "2026-01-01T00:00:00Z", UpdatedAt: "2026-01-02T00:00:00Z",
	}
	if record != want {
		t.Fatalf("record = %#v, want %#v", record, want)
	}
}

func TestWorkspaceToDomain_PreservesNilOptionalFields(t *testing.T) {
	record := WorkspaceToDomain(Workspace{ID: "ws-2", Kind: "folder"})
	if want := (workspace.Record{ID: "ws-2", Kind: workspace.KindFolder}); record != want {
		t.Fatalf("record = %#v, want %#v", record, want)
	}
}
