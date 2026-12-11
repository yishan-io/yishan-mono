package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"yishan/apps/cli/internal/platform/sqlite"
	domain "yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/localtask"
)

func openProjectTestStore(t *testing.T) (*sql.DB, *Projects) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return database, NewProjects(database)
}

func testProject(id string, prefix string) domain.Project {
	return domain.Project{
		ID:         id,
		Name:       "domain.Project " + id,
		SourceType: "git",
		RepoProvider: projectStringPointer(
			"github",
		),
		RepoURL:        projectStringPointer("https://github.com/acme/" + id + ".git"),
		RepoKey:        projectStringPointer("acme/" + id),
		TaskPrefix:     projectStringPointer(prefix),
		ContextEnabled: true,
		Commands:       []domain.Command{{Name: "test", Command: "go test ./..."}},
	}
}

func TestProjectStoreCreateStoresProjectAndPrimaryWorkspace(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	project := testProject("p1", "PONE")
	if err := store.Create(
		ctx,
		project,
		&domain.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/repo"},
	); err != nil {
		t.Fatalf("create: %v", err)
	}
	stored, err := store.Get(ctx, "p1")
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if len(stored.Commands) != 1 || stored.Icon != "folder" || stored.CreatedAt == "" {
		t.Fatalf("unexpected stored project: %#v", stored)
	}
	primary, found, err := workspacestore.NewWorkspaces(store.database).Primary(ctx, "p1", "node-1")
	if err != nil || !found {
		t.Fatalf("primary workspace: found=%v err=%v", found, err)
	}
	if primary.ID != "ws-1" || primary.LocalPath != "/repo" ||
		primary.Kind != "primary" {
		t.Fatalf("unexpected primary workspace: %#v", primary)
	}
}

func TestProjectStoreRejectsDuplicatePrefixAndRepo(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(ctx, testProject("p1", "PONE"), nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	samePrefix := testProject("p2", "PONE")
	if err := store.Create(ctx, samePrefix, nil); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected prefix conflict, got %v", err)
	}
	sameRepo := testProject("p3", "PTRE")
	sameRepo.RepoKey = projectStringPointer("acme/p1")
	if err := store.Create(ctx, sameRepo, nil); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected repo conflict, got %v", err)
	}
}

func TestProjectStoreDeleteRemovesProjectAndPrimaryWorkspace(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(
		ctx,
		testProject("p1", "PONE"),
		&domain.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/repo"},
	); err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := store.Delete(ctx, "p1"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := store.Get(ctx, "p1"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected deleted project to be gone, got %v", err)
	}
	if _, found, _ := workspacestore.NewWorkspaces(store.database).Primary(ctx, "p1", "node-1"); found {
		t.Fatal("expected primary workspace row to be removed")
	}
	if err := store.Create(ctx, testProject("p2", "PONE"), nil); err != nil {
		t.Fatalf("prefix must be reusable after delete: %v", err)
	}
	if err := store.Delete(ctx, "p1"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected not found on second delete, got %v", err)
	}
}

func TestProjectStoreDeleteRollsBackDependentCleanup(t *testing.T) {
	ctx := context.Background()
	database, store := openProjectTestStore(t)
	primary := &domain.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/repo"}
	if err := store.Create(ctx, testProject("p1", "PONE"), primary); err != nil {
		t.Fatalf("create: %v", err)
	}
	scope := localtask.ProjectKeyScope("p1")
	if _, err := database.ExecContext(ctx, `INSERT INTO task_key_counters VALUES (?, 1)`, scope); err != nil {
		t.Fatalf("seed task key counter: %v", err)
	}
	if _, err := database.ExecContext(ctx, `INSERT INTO hub_rules
		(id, project_id, node_id, name, trigger_source, trigger_type, action_kind, created_at, updated_at)
		VALUES ('job', 'p1', 'node-1', 'Job', 'schedule', 'schedule.due', 'agent_run', '', '');
		INSERT INTO hub_cursors VALUES ('schedule', 'job', '', '');
		INSERT INTO hub_events (id, source, type, subject, rule_id, dedupe_key, occurred_at, received_at)
		VALUES ('event', 'manual', 'manual.run', 'job', 'job', 'manual:1', '', '');
		INSERT INTO hub_runs (id, rule_id, event_id, project_id, node_id, subject, status, created_at)
		VALUES ('run', 'job', 'event', 'p1', 'node-1', 'job', 'succeeded', '')`); err != nil {
		t.Fatalf("seed job: %v", err)
	}
	if _, err := database.ExecContext(ctx, `CREATE TRIGGER fail_job_delete BEFORE DELETE ON hub_rules
		BEGIN SELECT RAISE(ABORT, 'test delete failure'); END`); err != nil {
		t.Fatalf("install trigger: %v", err)
	}
	if err := store.Delete(ctx, "p1"); err == nil || !strings.Contains(err.Error(), "test delete failure") {
		t.Fatalf("expected injected delete failure, got %v", err)
	}
	assertProjectRowCounts(t, database, scope, 1)
	if _, err := database.ExecContext(ctx, `DROP TRIGGER fail_job_delete`); err != nil {
		t.Fatalf("drop trigger: %v", err)
	}
	if err := store.Delete(ctx, "p1"); err != nil {
		t.Fatalf("retry delete: %v", err)
	}
	assertProjectRowCounts(t, database, scope, 0)
}

func assertProjectRowCounts(t *testing.T, database *sql.DB, scope string, want int) {
	t.Helper()
	for query, id := range map[string]string{
		`SELECT COUNT(*) FROM projects WHERE id = ?`:             "p1",
		`SELECT COUNT(*) FROM workspaces WHERE id = ?`:           "ws-1",
		`SELECT COUNT(*) FROM task_key_counters WHERE scope = ?`: scope,
		`SELECT COUNT(*) FROM hub_rules WHERE id = ?`:            "job",
		`SELECT COUNT(*) FROM hub_cursors WHERE key = ?`:         "job",
		`SELECT COUNT(*) FROM hub_runs WHERE rule_id = ?`:        "job",
		`SELECT COUNT(*) FROM hub_events WHERE rule_id = ?`:      "job",
	} {
		var got int
		if err := database.QueryRowContext(context.Background(), query, id).Scan(&got); err != nil || got != want {
			t.Errorf("%s (%s): count = %d, error = %v; want %d", query, id, got, err, want)
		}
	}
}

func TestProjectStoreUpdateRecordsFields(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(ctx, testProject("p1", "PONE"), nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	name, disabled := "Renamed", false
	commands := []domain.Command{}
	updated, err := store.Update(
		ctx,
		"p1",
		domain.Update{Name: &name, ContextEnabled: &disabled, Commands: &commands},
	)
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.Name != "Renamed" || updated.ContextEnabled || len(updated.Commands) != 0 {
		t.Fatalf("unexpected updated project: %#v", updated)
	}
	if _, err := store.Update(
		ctx,
		"missing",
		domain.Update{Name: &name},
	); !errors.Is(
		err,
		domain.ErrNotFound,
	) {
		t.Fatalf("expected not found, got %v", err)
	}
}

func TestProjectStoreSetPrimaryWorkspaceMovesExistingRow(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	project := testProject("p1", "PONE")
	if err := store.Create(
		ctx,
		project,
		&domain.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/old"},
	); err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := store.SetPrimaryWorkspace(
		ctx,
		project,
		domain.PrimaryWorkspaceInput{ID: "ws-new", NodeID: "node-1", LocalPath: "/new"},
	); err != nil {
		t.Fatalf("set primary: %v", err)
	}
	primary, _, _ := workspacestore.NewWorkspaces(store.database).Primary(ctx, "p1", "node-1")
	if primary.ID != "ws-1" || primary.LocalPath != "/new" {
		t.Fatalf("expected the existing row to move, got %#v", primary)
	}
}

func TestProjectStoreListsInStoredOrderThenCreationOrder(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	for index, id := range []string{"a", "b", "c", "d"} {
		project := testProject(id, "P"+id)
		project.CreatedAt = "2026-01-0" + string(rune('1'+index))
		if err := store.Create(ctx, project, nil); err != nil {
			t.Fatalf("create %s: %v", id, err)
		}
	}

	if err := store.Reorder(ctx, []string{"c", "a"}); err != nil {
		t.Fatalf("reorder: %v", err)
	}
	assertProjectIDs(t, store, "c", "a", "b", "d")

	// A later order replaces the earlier one completely.
	if err := store.Reorder(ctx, []string{"d"}); err != nil {
		t.Fatalf("reorder again: %v", err)
	}
	assertProjectIDs(t, store, "d", "a", "b", "c")
}

func TestProjectStoreUpdatesHidden(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(ctx, testProject("a", "PA"), nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	hidden := true
	project, err := store.Update(ctx, "a", domain.Update{Hidden: &hidden})
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if !project.Hidden {
		t.Fatal("project not hidden after update")
	}
}

func TestProjectStoreReordersWorkspacesWithinTheirProject(t *testing.T) {
	ctx := context.Background()
	database, store := openProjectTestStore(t)
	if err := store.Create(ctx, testProject("a", "PA"), nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	workspaces := workspacestore.NewWorkspaces(database)
	for _, id := range []string{"w1", "w2", "w3"} {
		branch := "branch-" + id
		if err := workspaces.Create(
			ctx,
			&workspace.Record{ID: id, ProjectID: "a", NodeID: "node",
				Kind: "worktree", Status: "active", Branch: &branch, LocalPath: "/" + id},
		); err != nil {
			t.Fatalf("create workspace %s: %v", id, err)
		}
	}

	if err := store.ReorderWorkspaces(ctx, []string{"w3", "w1"}); err != nil {
		t.Fatalf("reorder workspaces: %v", err)
	}
	listed, err := workspaces.ListLiveByProject(ctx, "a")
	if err != nil {
		t.Fatalf("list workspaces: %v", err)
	}
	got := make([]string, 0, len(listed))
	for _, workspace := range listed {
		got = append(got, workspace.ID)
	}
	if strings.Join(got, ",") != "w3,w1,w2" {
		t.Fatalf("workspace order = %v, want w3,w1,w2", got)
	}
}

func assertProjectIDs(t *testing.T, store *Projects, want ...string) {
	t.Helper()
	projects, err := store.List(context.Background())
	if err != nil {
		t.Fatalf("list projects: %v", err)
	}
	got := make([]string, 0, len(projects))
	for _, project := range projects {
		got = append(got, project.ID)
	}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("project order = %v, want %v", got, want)
	}
}

func projectStringPointer(value string) *string { return &value }
