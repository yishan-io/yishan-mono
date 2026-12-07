package sqlite

import "testing"

func TestMigrate_039KeysPullRequestsByRepository(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "039")
	if _, err := database.Exec(`INSERT INTO workspaces (id, node_id, kind, local_path) VALUES
		('ws', 'n', 'worktree', '/trees/ws')`); err != nil {
		t.Fatalf("seed workspace: %v", err)
	}
	if _, err := database.Exec(`INSERT INTO workspace_pull_requests
		(id, workspace_id, organization_id, pr_id, url, state, detected_at, resolved_at) VALUES
		('github', 'ws', '', '7', 'https://github.com/acme/app/pull/7', 'open', 'd', NULL),
		('enterprise', 'ws', '', '8', 'https://git.corp.example/team/lib/pull/8', 'merged', 'd', 'r'),
		('no-url', 'ws', '', '9', NULL, 'open', 'd', NULL)`); err != nil {
		t.Fatalf("seed pull requests: %v", err)
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	want := map[string]string{"github": "acme/app", "enterprise": "team/lib", "no-url": ""}
	for id, wantNameWithOwner := range want {
		var nameWithOwner, source string
		var resolvedAt *string
		if err := database.QueryRow(`SELECT name_with_owner, source, resolved_at
			FROM workspace_pull_requests WHERE id = ?`, id).Scan(&nameWithOwner, &source, &resolvedAt); err != nil {
			t.Fatalf("read pull request %s: %v", id, err)
		}
		if nameWithOwner != wantNameWithOwner || source != "branch" {
			t.Errorf("pull request %s = (%q, %q), want (%q, branch)", id, nameWithOwner, source, wantNameWithOwner)
		}
		if (id == "enterprise") != (resolvedAt != nil) {
			t.Errorf("pull request %s resolved_at = %v, not copied", id, resolvedAt)
		}
	}
	if _, err := database.Exec(`INSERT INTO workspace_pull_requests
		(id, workspace_id, name_with_owner, pr_id, state, detected_at)
		VALUES ('other-repo', 'ws', 'acme/lib', '7', 'open', 'd')`); err != nil {
		t.Fatalf("the same number in another repository must be accepted: %v", err)
	}
}
