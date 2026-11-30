package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"
)

func openProjectTestStore(t *testing.T) (*sql.DB, *ProjectStore) {
	t.Helper()
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return database, NewProjectStore(database)
}

func testProject(id string, prefix string) Project {
	return Project{
		ID: id, OrganizationID: "org-1", Name: "Project " + id, SourceType: "git",
		RepoProvider: stringPointer("github"), RepoURL: stringPointer("https://github.com/acme/" + id + ".git"),
		RepoKey: stringPointer("acme/" + id), TaskPrefix: stringPointer(prefix), ContextEnabled: true,
		Commands: []ProjectCommand{{Name: "test", Command: "go test ./..."}},
	}
}

func TestProjectStoreCreateStoresProjectAndPrimaryWorkspace(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	project := testProject("p1", "PONE")
	if err := store.Create(
		ctx,
		project,
		&PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/repo"},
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
	primary, found, err := store.PrimaryWorkspace(ctx, "p1", "node-1")
	if err != nil || !found {
		t.Fatalf("primary workspace: found=%v err=%v", found, err)
	}
	if primary.ID != "ws-1" || primary.LocalPath != "/repo" || primary.OrganizationID != "org-1" ||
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
	if err := store.Create(ctx, samePrefix, nil); !errors.Is(err, ErrProjectConflict) {
		t.Fatalf("expected prefix conflict, got %v", err)
	}
	sameRepo := testProject("p3", "PTRE")
	sameRepo.RepoKey = stringPointer("acme/p1")
	if err := store.Create(ctx, sameRepo, nil); !errors.Is(err, ErrProjectConflict) {
		t.Fatalf("expected repo conflict, got %v", err)
	}
	otherOrg := testProject("p4", "PONE")
	otherOrg.OrganizationID = "org-2"
	otherOrg.RepoKey = stringPointer("acme/p1")
	if err := store.Create(ctx, otherOrg, nil); err != nil {
		t.Fatalf("other organization must not conflict: %v", err)
	}
}

func TestProjectStoreDeleteRemovesProjectAndPrimaryWorkspace(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(
		ctx,
		testProject("p1", "PONE"),
		&PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/repo"},
	); err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := store.Delete(ctx, "p1"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := store.Get(ctx, "p1"); !errors.Is(err, ErrProjectNotFound) {
		t.Fatalf("expected deleted project to be gone, got %v", err)
	}
	if _, found, _ := store.PrimaryWorkspace(ctx, "p1", "node-1"); found {
		t.Fatal("expected primary workspace row to be removed")
	}
	if err := store.Create(ctx, testProject("p2", "PONE"), nil); err != nil {
		t.Fatalf("prefix must be reusable after delete: %v", err)
	}
	if err := store.Delete(ctx, "p1"); !errors.Is(err, ErrProjectNotFound) {
		t.Fatalf("expected not found on second delete, got %v", err)
	}
}

func TestProjectStoreUpdateRecordsFields(t *testing.T) {
	ctx := context.Background()
	_, store := openProjectTestStore(t)
	if err := store.Create(ctx, testProject("p1", "PONE"), nil); err != nil {
		t.Fatalf("create: %v", err)
	}
	name, disabled := "Renamed", false
	commands := []ProjectCommand{}
	updated, err := store.Update(ctx, "p1", ProjectUpdate{Name: &name, ContextEnabled: &disabled, Commands: &commands})
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.Name != "Renamed" || updated.ContextEnabled || len(updated.Commands) != 0 {
		t.Fatalf("unexpected updated project: %#v", updated)
	}
	if _, err := store.Update(ctx, "missing", ProjectUpdate{Name: &name}); !errors.Is(err, ErrProjectNotFound) {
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
		&PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/old"},
	); err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := store.SetPrimaryWorkspace(
		ctx,
		project,
		PrimaryWorkspaceInput{ID: "ws-new", NodeID: "node-1", LocalPath: "/new"},
	); err != nil {
		t.Fatalf("set primary: %v", err)
	}
	primary, _, _ := store.PrimaryWorkspace(ctx, "p1", "node-1")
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

	if err := store.Reorder(ctx, "org-1", []string{"c", "a"}); err != nil {
		t.Fatalf("reorder: %v", err)
	}
	assertProjectIDs(t, store, "c", "a", "b", "d")

	// A later order replaces the earlier one completely.
	if err := store.Reorder(ctx, "org-1", []string{"d"}); err != nil {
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
	project, err := store.Update(ctx, "a", ProjectUpdate{Hidden: &hidden})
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
	workspaces := NewWorkspaceStore(database)
	for _, id := range []string{"w1", "w2", "w3"} {
		branch := "branch-" + id
		if err := workspaces.Create(ctx, &Workspace{ID: id, OrganizationID: "org-1", ProjectID: "a", NodeID: "node",
			Kind: "worktree", Status: "active", Branch: &branch, LocalPath: "/" + id}); err != nil {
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

func assertProjectIDs(t *testing.T, store *ProjectStore, want ...string) {
	t.Helper()
	projects, err := store.ListByOrganization(context.Background(), "org-1")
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
