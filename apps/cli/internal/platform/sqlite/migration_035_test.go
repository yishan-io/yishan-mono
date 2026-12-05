package sqlite

import (
	"testing"
)

func TestMigrate_035DropsLocalOrganizations(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "035")
	for _, statement := range []string{
		`INSERT INTO projects (id, organization_id, created_by_user_id, name, task_prefix, repo_key)
			VALUES ('p1', 'org-a', 'user-1', 'One', 'ONE', 'acme/one')`,
		`INSERT INTO workspaces (id, organization_id, project_id, node_id, kind, branch, local_path)
			VALUES ('w1', 'org-a', 'p1', 'node', 'worktree', 'b1', '/w1')`,
		`INSERT INTO local_tasks (id, organization_id, project_id, title, status, priority)
			VALUES ('t1', 'org-a', 'p1', 'Task', 'new', 'medium')`,
		`INSERT INTO preferences (scope, key, value) VALUES ('org-a', 'task.filter', '{"a":1}'),
			('org-a', 'project.navigator', '{}'), ('user', 'theme.settings', '{}')`,
	} {
		if _, err := database.Exec(statement); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	var orgs string
	if err := database.QueryRow(`SELECT
		(SELECT organization_id || '|' || IFNULL(created_by_user_id, 'null') FROM projects WHERE id = 'p1') || ',' ||
		(SELECT organization_id FROM workspaces WHERE id = 'w1') || ',' ||
		(SELECT IFNULL(organization_id, 'null') FROM local_tasks WHERE id = 't1')`).Scan(&orgs); err != nil {
		t.Fatalf("read orgs: %v", err)
	}
	if orgs != "|null,,null" {
		t.Fatalf("organizations after 035 = %q", orgs)
	}
	var preferences string
	if err := database.QueryRow(`SELECT group_concat(scope || ':' || key, ',') FROM
		(SELECT scope, key FROM preferences ORDER BY scope, key)`).Scan(&preferences); err != nil {
		t.Fatalf("read preferences: %v", err)
	}
	if preferences != "org-a:project.navigator,user:task.filter,user:theme.settings" {
		t.Fatalf("preferences after 035 = %q", preferences)
	}
}
