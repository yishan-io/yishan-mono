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
	if rows["acme/app#7"].ResolvedAt != nil || rows["acme/lib#7"].ResolvedAt == nil {
		t.Fatalf("only acme/lib#7 should be resolved, got %#v", rows)
	}
	if err := store.ResolvePR(ctx, "workspace-1", "other/repo", "7"); err == nil {
		t.Fatal("resolving a pull request of another repository should fail")
	}
}

func TestPullRequests_UpsertKeepsAnAgentsSourceAndOrigin(t *testing.T) {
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
	if row.Source != workspace.PullRequestSourceAgent || row.OriginTabID == nil || *row.OriginTabID != "tab-1" {
		t.Fatalf("source and origin must be kept: %#v", row)
	}
	if row.UntrackedAt != nil {
		t.Fatalf("the workspace's pull request is followed again: %#v", row)
	}
}

func TestPullRequests_UpsertRecordsAnAgentsOrigin(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	observed := &workspace.PullRequest{Number: 7, NameWithOwner: "acme/app", Status: "open"}
	if err := store.UpsertPR(ctx, "workspace-1", observed); err != nil {
		t.Fatalf("upsert: %v", err)
	}
	if row := listByNameWithOwner(t, store)["acme/app#7"]; row.Source != workspace.PullRequestSourceBranch {
		t.Fatalf("a pull request found on the branch is the branch's: %#v", row)
	}

	opened := *observed
	opened.Source, opened.OriginTabID, opened.OriginSessionID = workspace.PullRequestSourceAgent, "tab-1", "session-1"
	if err := store.UpsertPR(ctx, "workspace-1", &opened); err != nil {
		t.Fatalf("upsert agent's: %v", err)
	}

	row := listByNameWithOwner(t, store)["acme/app#7"]
	if row.Source != workspace.PullRequestSourceAgent || row.OriginSessionID == nil ||
		*row.OriginSessionID != "session-1" || row.OriginTabID == nil || *row.OriginTabID != "tab-1" {
		t.Fatalf("the agent's source and origin are recorded: %#v", row)
	}
}

func TestPullRequests_StateInProjectReadsTheLatestByNumber(t *testing.T) {
	ctx := context.Background()
	store := openTestPullRequests(t)
	pr := &workspace.PullRequest{Number: 714, NameWithOwner: "acme/app", Status: "merged"}
	if err := store.UpsertPR(ctx, "workspace-1", pr); err != nil {
		t.Fatal(err)
	}
	state, found, err := store.StateInProject(ctx, "project-1", 714)
	if err != nil || !found || state != "merged" {
		t.Fatalf("state = %q, %v, %v; want merged", state, found, err)
	}
	if _, found, _ := store.StateInProject(ctx, "project-2", 714); found {
		t.Fatal("a pull request of another project was found")
	}
}
