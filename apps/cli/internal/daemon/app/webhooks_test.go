package app

import (
	"context"
	"testing"

	githubsource "yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/rpc/relay/protocol"
	"yishan/apps/cli/internal/workspace"
)

func TestReceiveHookEvents_RejectsSourcesWithoutAHandler(t *testing.T) {
	status, reason, err := receiveHookEvents(nil, nil)(context.Background(), relay.HookEvent{
		HookID: "hook-1", Source: "gitlab",
	})
	if err != nil || status != protocol.EventRejected || reason == "" {
		t.Fatalf("gitlab event = %s (%q), %v; want rejected with a reason", status, reason, err)
	}
}

func TestOriginRules_FindsTheRuleThatCreatedTheWorkspace(t *testing.T) {
	database := openTestDB(t)
	t.Cleanup(func() { _ = database.Close() })
	st := newStores(database)
	if _, err := database.Exec(`
		INSERT INTO hub_rules (id, project_id, node_id, name, trigger_source, trigger_type, action_kind, created_at,
			updated_at) VALUES ('rule', 'project-1', 'node', 'r', 'github', 't', 'delegate', '', '');
		INSERT INTO hub_events (id, source, type, subject, dedupe_key, occurred_at, received_at)
			VALUES ('event', 'github', 't', 's', 'k', '', '');
		INSERT INTO hub_runs (id, rule_id, event_id, project_id, node_id, subject, status, workspace_id, created_at)
			VALUES ('run', 'rule', 'event', 'project-1', 'node', 's', 'succeeded', 'delegated', '')`); err != nil {
		t.Fatalf("seed the hub: %v", err)
	}
	ctx := context.Background()
	for id, branch := range map[string]string{"delegated": "auto/fix-1", "by-hand": "feature"} {
		if err := st.Workspaces.Create(ctx, &workspace.Record{
			ID: id, ProjectID: "project-1", NodeID: "node", Branch: &branch, LocalPath: "/" + id,
		}); err != nil {
			t.Fatalf("seed workspace: %v", err)
		}
	}
	if err := st.PullRequests.UpsertPR(ctx, "delegated", &workspace.PullRequest{
		NameWithOwner: "Acme/App", Number: 7,
	}); err != nil {
		t.Fatalf("seed pull request: %v", err)
	}
	for name, tc := range map[string]struct {
		branch string
		number int
		want   int
	}{
		"its branch":                         {branch: "auto/fix-1", want: 1},
		"a comment on its pull request":      {number: 7, want: 1},
		"a workspace made by hand":           {branch: "feature"},
		"another pull request":               {number: 8},
		"neither a branch nor a PR is known": {},
	} {
		rules, err := originRules(st)(ctx, githubsource.Origin{
			Repo: "acme/app", ProjectIDs: []string{"project-1"}, Branch: tc.branch, PullRequest: tc.number,
		})
		if err != nil || len(rules) != tc.want {
			t.Errorf("%s: rules = %v, %v; want %d", name, rules, err, tc.want)
		}
	}
}
