package service

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestWorkspaceListPullRequests_ReturnsRecordedHistoryNewestFirst(t *testing.T) {
	s, store := newCheckoutHandler(t)
	pullRequests := workspacestore.NewPullRequests(s.testDatabase())
	s.deps.PullRequestStore = pullRequests
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "closed", LocalPath: t.TempDir(),
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	ctx := context.Background()
	metadata := `{"number":7}`
	const insertLegacy = `INSERT INTO workspace_pull_requests
		(id, workspace_id, name_with_owner, pr_id, title, state, metadata, detected_at)
		VALUES ('legacy', 'workspace-1', 'acme/repo', '7', 'Older PR', 'merged', ?, '2026-07-01T00:00:00Z')`
	if _, err := s.testDatabase().ExecContext(ctx, insertLegacy, metadata); err != nil {
		t.Fatalf("seed legacy pull request: %v", err)
	}
	if err := pullRequests.ResolvePR(ctx, "workspace-1", "acme/repo", "7"); err != nil {
		t.Fatalf("resolve pull request: %v", err)
	}
	newer := &workspace.PullRequest{
		Number: 9, NameWithOwner: "acme/repo", Status: "review", UpdatedAt: "2026-07-03T00:00:00Z",
	}
	if err := pullRequests.UpsertPR(ctx, "workspace-1", newer); err != nil {
		t.Fatalf("insert new pull request: %v", err)
	}

	params, err := json.Marshal(rpc.WorkspaceListPullRequestsParams{WorkspaceID: "workspace-1"})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceListPullRequests, params)
	if err != nil {
		t.Fatalf("list pull requests: %v", err)
	}
	records := result.(ListPullRequestsResult).PullRequests
	if len(records) != 2 || records[0].PRID != "9" || records[1].PRID != "7" {
		t.Fatalf("expected PRs 9 then 7, got %#v", records)
	}
	created, older := records[0], records[1]
	if created.ID == "" || created.State != "open" || created.ResolvedAt != nil || created.Title != nil ||
		created.NameWithOwner != "acme/repo" || created.Source != workspace.PullRequestSourceBranch ||
		created.UntrackedAt != nil {
		t.Fatalf("unexpected new record %#v", created)
	}
	if older.ID != "legacy" || older.State != "merged" || older.Title == nil || *older.Title != "Older PR" ||
		older.Metadata == nil || *older.Metadata != metadata || older.ResolvedAt == nil {
		t.Fatalf("unexpected older record %#v", older)
	}
}

func TestWorkspaceListPullRequests_EmptyHistoryIsAnEmptyList(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	s.deps.PullRequestStore = workspacestore.NewPullRequests(s.testDatabase())
	params, err := json.Marshal(rpc.WorkspaceListPullRequestsParams{WorkspaceID: "workspace-unknown"})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceListPullRequests, params)
	if err != nil {
		t.Fatalf("list pull requests: %v", err)
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		t.Fatalf("marshal result: %v", err)
	}
	if string(encoded) != `{"pullRequests":[]}` {
		t.Fatalf("expected an empty JSON list, got %s", encoded)
	}
}

func TestWorkspaceListPullRequests_RequiresWorkspaceID(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	params, err := json.Marshal(rpc.WorkspaceListPullRequestsParams{WorkspaceID: "  "})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceListPullRequests, params); err == nil {
		t.Fatal("expected a blank workspaceId to be rejected")
	}
}
