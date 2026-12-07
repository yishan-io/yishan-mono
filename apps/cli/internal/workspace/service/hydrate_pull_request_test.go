package service

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestHydrate_RestoresBranchAndRegisteredPullRequests(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: t.TempDir(),
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	// Newest first: an agent pull request and an untracked branch pull request
	// come before the tracked branch pull request, whose metadata predates
	// nameWithOwner.
	if _, err := database.Exec(`INSERT INTO workspace_pull_requests
		(id, workspace_id, name_with_owner, pr_id, state, metadata, source, detected_at, untracked_at) VALUES
		('agent', 'workspace-1', 'acme/lib', '50', 'open', '{"number":50}', 'agent', '2026-12-03', NULL),
		('gone', 'workspace-1', 'acme/lib', '51', 'open', '{"number":51}', 'user', '2026-12-03', '2026-12-04'),
		('untracked', 'workspace-1', 'acme/app', '43', 'open', '{"number":43}', 'branch', '2026-12-02', '2026-12-02'),
		('branch', 'workspace-1', 'acme/app', '42', 'open', '{"number":42}', 'branch', '2026-12-01', NULL)`,
	); err != nil {
		t.Fatalf("seed pull requests: %v", err)
	}

	registry := instance.NewRegistry()
	tracker := workspacepr.New(workspacepr.TrackerDeps{Instances: registry})
	t.Cleanup(tracker.Stop)
	svc := New(Deps{
		WorkspaceStore: workspaceStore, PullRequestStore: workspacestore.NewPullRequests(database),
		Registry: registry, PRTracker: tracker,
	})
	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate: %v", err)
	}

	restored, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatal("workspace not restored")
	}
	if restored.PullRequest == nil || restored.PullRequest.Number != 42 ||
		restored.PullRequest.NameWithOwner != "acme/app" {
		t.Fatalf("expected tracked branch pull request acme/app#42, got %#v", restored.PullRequest)
	}
	registered := tracker.ListTracked("workspace-1")
	if len(registered) != 2 || registered[1].PullRequest.Number != 50 ||
		registered[1].Source != workspace.PullRequestSourceAgent {
		t.Fatalf("expected the branch pull request and agent acme/lib#50 only, got %#v", registered)
	}
}
