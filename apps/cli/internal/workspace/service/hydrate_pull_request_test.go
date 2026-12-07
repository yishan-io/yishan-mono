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

func TestHydrate_RestoresTheNewestOpenPullRequestWithItsOrigin(t *testing.T) {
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
	// Newest first: a pull request a removed feature untracked and a merged
	// one come before the open agent's pull request, whose metadata predates
	// nameWithOwner; an older open one follows.
	if _, err := database.Exec(`INSERT INTO workspace_pull_requests
		(id, workspace_id, name_with_owner, pr_id, state, metadata, source, origin_tab_id, origin_session_id,
		detected_at, resolved_at, untracked_at) VALUES
		('gone', 'workspace-1', 'acme/lib', '51', 'open', '{"number":51}', 'user', NULL, NULL,
			'2026-12-04', NULL, '2026-12-04'),
		('merged', 'workspace-1', 'acme/app', '43', 'merged', '{"number":43}', 'branch', NULL, NULL,
			'2026-12-03', '2026-12-03', NULL),
		('agent', 'workspace-1', 'acme/app', '42', 'open', '{"number":42}', 'agent', 'tab-1', 'session-1',
			'2026-12-02', NULL, NULL),
		('older', 'workspace-1', 'acme/app', '40', 'open', '{"number":40}', 'branch', NULL, NULL,
			'2026-12-01', NULL, NULL)`,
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
	got := restored.PullRequest
	if got == nil || got.Number != 42 || got.NameWithOwner != "acme/app" {
		t.Fatalf("expected the newest open pull request acme/app#42, got %#v", got)
	}
	if got.Source != workspace.PullRequestSourceAgent || got.OriginTabID != "tab-1" ||
		got.OriginSessionID != "session-1" {
		t.Fatalf("expected the agent that opened it as its origin, got %#v", got)
	}
}
