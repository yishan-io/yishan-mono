package store

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/workspace"
)

func openTestPullRequests(t *testing.T) *PullRequests {
	t.Helper()
	database := openCleanupStoreTestDB(t)
	if err := NewWorkspaces(database).Create(context.Background(), &workspace.Record{
		ID: "workspace-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: t.TempDir(),
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	return NewPullRequests(database)
}

func listByNameWithOwner(t *testing.T, store *PullRequests) map[string]workspace.PullRequestHistory {
	t.Helper()
	rows, err := store.ListPRsByWorkspace(context.Background(), "workspace-1")
	if err != nil {
		t.Fatalf("list pull requests: %v", err)
	}
	byKey := make(map[string]workspace.PullRequestHistory, len(rows))
	for _, row := range rows {
		byKey[row.NameWithOwner+"#"+row.PRID] = row
	}
	return byKey
}

func TestPullRequests_SameNumberInTwoRepositoriesIsTwoPullRequests(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	for _, nameWithOwner := range []string{"acme/app", "acme/lib"} {
		pr := &workspace.PullRequest{Number: 7, NameWithOwner: nameWithOwner, Status: "open"}
		if err := store.UpsertPR(ctx, "workspace-1", pr); err != nil {
			t.Fatalf("upsert %s: %v", nameWithOwner, err)
		}
	}
	if err := store.ResolvePR(ctx, "workspace-1", "acme/lib", "7"); err != nil {
		t.Fatalf("resolve: %v", err)
	}

	rows := listByNameWithOwner(t, store)
	if len(rows) != 2 {
		t.Fatalf("expected two pull requests, got %#v", rows)
	}
	if !rows["acme/app#7"].IsTracked() || rows["acme/lib#7"].IsTracked() {
		t.Fatalf("only acme/lib#7 should be resolved, got %#v", rows)
	}
	if err := store.ResolvePR(ctx, "workspace-1", "other/repo", "7"); err == nil {
		t.Fatal("resolving a pull request of another repository should fail")
	}
}

func TestPullRequests_UpsertKeepsSourceOriginAndUntracked(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	if _, err := store.database.ExecContext(ctx, `INSERT INTO workspace_pull_requests
		(id, workspace_id, name_with_owner, pr_id, state, source, origin_tab_id, detected_at, untracked_at)
		VALUES ('agent-pr', 'workspace-1', 'acme/app', '7', 'open', 'agent', 'tab-1',
		'2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`); err != nil {
		t.Fatalf("seed agent pull request: %v", err)
	}

	pr := &workspace.PullRequest{Number: 7, NameWithOwner: "acme/app", Title: "Renamed", Status: "merged"}
	if err := store.UpsertPR(ctx, "workspace-1", pr); err != nil {
		t.Fatalf("upsert: %v", err)
	}

	row := listByNameWithOwner(t, store)["acme/app#7"]
	if row.ID != "agent-pr" || row.Title == nil || *row.Title != "Renamed" || row.State != "merged" {
		t.Fatalf("observed fields were not refreshed: %#v", row)
	}
	if row.Source != workspace.PullRequestSourceAgent || row.OriginTabID == nil || *row.OriginTabID != "tab-1" ||
		row.UntrackedAt == nil {
		t.Fatalf("source, origin and untracked_at must be kept: %#v", row)
	}
}

func TestPullRequests_TrackRegistersBranchRowsAndKeepsRegisteredOrigin(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	observed := &workspace.PullRequest{Number: 7, NameWithOwner: "acme/app", Status: "open"}
	if err := store.UpsertPR(ctx, "workspace-1", observed); err != nil {
		t.Fatalf("upsert: %v", err)
	}

	agent := workspace.TrackedPullRequest{PullRequest: *observed, Source: workspace.PullRequestSourceAgent,
		OriginTabID: "tab-1", OriginSessionID: "session-1"}
	if err := store.TrackPR(ctx, "workspace-1", agent); err != nil {
		t.Fatalf("track: %v", err)
	}
	user := workspace.TrackedPullRequest{PullRequest: *observed, Source: workspace.PullRequestSourceUser}
	user.PullRequest.Title = "Renamed"
	if err := store.TrackPR(ctx, "workspace-1", user); err != nil {
		t.Fatalf("track again: %v", err)
	}

	row := listByNameWithOwner(t, store)["acme/app#7"]
	if row.Source != workspace.PullRequestSourceAgent || row.OriginSessionID == nil ||
		*row.OriginSessionID != "session-1" || row.Title == nil || *row.Title != "Renamed" {
		t.Fatalf("a branch row takes the first registration's source and origin: %#v", row)
	}
}

func TestPullRequests_UntrackAndTrackAgain(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	entry := workspace.TrackedPullRequest{
		PullRequest: workspace.PullRequest{Number: 7, NameWithOwner: "acme/app", Status: "open"},
		Source:      workspace.PullRequestSourceUser,
	}
	if err := store.TrackPR(ctx, "workspace-1", entry); err != nil {
		t.Fatalf("track: %v", err)
	}
	if err := store.UntrackPR(ctx, "workspace-1", "ACME/app", 7); err != nil {
		t.Fatalf("untrack: %v", err)
	}
	if row := listByNameWithOwner(t, store)["acme/app#7"]; row.IsTracked() {
		t.Fatalf("expected untracked: %#v", row)
	}
	if err := store.UntrackPR(ctx, "workspace-1", "acme/app", 8); err == nil {
		t.Fatal("untracking an unknown pull request should fail")
	}
	if err := store.TrackPR(ctx, "workspace-1", entry); err != nil {
		t.Fatalf("track again: %v", err)
	}
	if row := listByNameWithOwner(t, store)["acme/app#7"]; !row.IsTracked() {
		t.Fatalf("registering again tracks it again: %#v", row)
	}
}
