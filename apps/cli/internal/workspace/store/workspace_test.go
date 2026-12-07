package store

import (
	"context"
	"errors"
	"testing"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/workspace"
)

func TestWorkspaces_CreateListUpdateAndDelete(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	record := workspace.Record{
		ProjectID: "project-1",
		NodeID:    "node-1",
		Kind:      "worktree",
		Status:    "active",
		Branch:    stringPointer("feature/local-db"),
		LocalPath: "/tmp/yishan-local-db",
	}

	if err := workspaceStore.Create(ctx, &record); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if record.ID == "" {
		t.Fatal("expected create to assign an id")
	}

	workspaces, err := workspaceStore.ListByProject(ctx, "project-1")
	if err != nil {
		t.Fatalf("list project workspaces: %v", err)
	}
	if len(workspaces) != 1 || workspaces[0].LocalPath != record.LocalPath {
		t.Fatalf("expected created workspace, got %#v", workspaces)
	}

	closedStatus := workspace.StatusClosed
	if err := workspaceStore.Update(ctx, record.ID, workspace.RecordUpdate{Status: &closedStatus}); err != nil {
		t.Fatalf("update workspace: %v", err)
	}
	updatedWorkspace, err := workspaceStore.Get(ctx, record.ID)
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if updatedWorkspace.Status != closedStatus {
		t.Fatalf("expected closed workspace, got %#v", updatedWorkspace)
	}

	if err := workspaceStore.Delete(ctx, record.ID); err != nil {
		t.Fatalf("delete workspace: %v", err)
	}
	_, err = workspaceStore.Get(ctx, record.ID)
	if !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("expected not found after delete, got %v", err)
	}
}

func TestWorkspaces_Create_RejectsDuplicateActiveWorkspace(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	branch := stringPointer("feature/local-db")
	firstWorkspace := workspace.Record{
		ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: branch, LocalPath: "/tmp/one",
	}
	secondWorkspace := firstWorkspace
	secondWorkspace.LocalPath = "/tmp/two"

	if err := workspaceStore.Create(ctx, &firstWorkspace); err != nil {
		t.Fatalf("create first workspace: %v", err)
	}
	if err := workspaceStore.Create(ctx, &secondWorkspace); err == nil {
		t.Fatal("expected duplicate active workspace to be rejected")
	}
}

func openTestWorkspaces(t *testing.T) *Workspaces {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return NewWorkspaces(database)
}

func TestWorkspaces_CreateFolder_ListFoldersAndDelete(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)

	folder, err := workspaceStore.CreateFolder(ctx, FolderInput{LocalPath: "/tmp/folder-a", NodeID: "node-1"})
	if err != nil {
		t.Fatalf("create folder workspace: %v", err)
	}
	if folder.ID == "" {
		t.Fatal("expected create folder to assign an id")
	}
	if folder.ProjectID != "" {
		t.Fatalf("expected empty project id, got %q", folder.ProjectID)
	}

	folders, err := workspaceStore.ListFolders(ctx)
	if err != nil {
		t.Fatalf("list folder workspaces: %v", err)
	}
	if len(folders) != 1 {
		t.Fatalf("expected one folder workspace, got %#v", folders)
	}
	if folders[0].ProjectID != "" {
		t.Fatalf("expected scanned folder to have an empty project id, got %#v", folders[0])
	}

	if err := workspaceStore.Delete(ctx, folder.ID); err != nil {
		t.Fatalf("delete folder workspace: %v", err)
	}
	folders, err = workspaceStore.ListFolders(ctx)
	if err != nil {
		t.Fatalf("list folder workspaces after delete: %v", err)
	}
	if len(folders) != 0 {
		t.Fatalf("expected no folder workspaces after delete, got %#v", folders)
	}
}

func TestWorkspaces_CreateFolder_MultipleFoldersSameNodeDoNotCollide(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)

	if _, err := workspaceStore.CreateFolder(
		ctx,
		FolderInput{LocalPath: "/tmp/folder-a", NodeID: "node-1"},
	); err != nil {
		t.Fatalf("create first folder workspace: %v", err)
	}
	if _, err := workspaceStore.CreateFolder(
		ctx,
		FolderInput{LocalPath: "/tmp/folder-b", NodeID: "node-1"},
	); err != nil {
		t.Fatalf("create second folder workspace on same node should not collide with unique index: %v", err)
	}

	folders, err := workspaceStore.ListFolders(ctx)
	if err != nil {
		t.Fatalf("list folder workspaces: %v", err)
	}
	if len(folders) != 2 {
		t.Fatalf("expected two folder workspaces, got %#v", folders)
	}
}

func TestWorkspaces_CreateFolder_PersistsName(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)

	folder, err := workspaceStore.CreateFolder(ctx, FolderInput{
		LocalPath: "/tmp/folder-named",
		NodeID:    "node-1",
		Name:      "My Folder",
	})
	if err != nil {
		t.Fatalf("create named folder workspace: %v", err)
	}
	if folder.Name != "My Folder" {
		t.Fatalf("expected name persisted on create result, got %#v", folder.Name)
	}

	folders, err := workspaceStore.ListFolders(ctx)
	if err != nil {
		t.Fatalf("list folder workspaces: %v", err)
	}
	if len(folders) != 1 || folders[0].Name != "My Folder" {
		t.Fatalf("expected named folder workspace scanned back with name, got %#v", folders)
	}
}

func TestWorkspaces_CreateFolder_SamePathRejected(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)

	if _, err := workspaceStore.CreateFolder(
		ctx,
		FolderInput{LocalPath: "/tmp/folder-dup", NodeID: "node-1"},
	); err != nil {
		t.Fatalf("create first folder workspace: %v", err)
	}
	// A second folder row for the same live local path must be rejected by the
	// partial unique index (idx_workspaces_local_folder_path) regardless of node
	// or name, closing the GetByPath TOCTOU window at the DB layer.
	if _, err := workspaceStore.CreateFolder(
		ctx,
		FolderInput{LocalPath: "/tmp/folder-dup", NodeID: "node-2"},
	); err == nil {
		t.Fatal("expected duplicate folder path to be rejected by unique index")
	}
}

func TestStore_ListPreservesOptionalAndEmptyFields(t *testing.T) {
	raw := openTestWorkspaces(t)
	ctx := context.Background()

	branch := "feature/x"
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: "/tmp/ws-1",
	}); err != nil {
		t.Fatalf("create ws-1: %v", err)
	}
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-2", Kind: "folder", Status: "closed", LocalPath: "/tmp/ws-2",
	}); err != nil {
		t.Fatalf("create ws-2: %v", err)
	}

	rows, err := raw.List(ctx)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows = %d, want 2", len(rows))
	}

	first := rows[0]
	if first.Branch == nil || *first.Branch != "feature/x" {
		t.Fatalf("row.Branch = %v, want feature/x", first.Branch)
	}
	if first.Kind != "worktree" || first.Status != "active" {
		t.Fatalf("row = %#v", first)
	}

	second := rows[1]
	if second.Branch != nil {
		t.Fatalf("empty optional fields must stay nil, got %#v", second)
	}
	if second.Kind != "folder" || second.Status != "closed" {
		t.Fatalf("row2 = %#v", second)
	}
}

func TestStore_UpdateReturnsNotFoundSentinel(t *testing.T) {
	store := openTestWorkspaces(t)
	status := workspace.StatusClosed
	err := store.Update(context.Background(), "missing", workspace.RecordUpdate{Status: &status})
	if !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("err = %v, want workspace.ErrNotFound", err)
	}
}

func TestWorkspaces_FolderLookStartsEmptyAndIsUpdated(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	folder, err := workspaceStore.CreateFolder(ctx, FolderInput{LocalPath: "/tmp/bot", NodeID: "node-1"})
	if err != nil {
		t.Fatalf("create folder workspace: %v", err)
	}
	stored, err := workspaceStore.Get(ctx, folder.ID)
	if err != nil {
		t.Fatalf("get folder workspace: %v", err)
	}
	if stored.Icon != "" || stored.Color != "" {
		t.Fatalf("a new folder has look %q %q, want none", stored.Icon, stored.Color)
	}

	icon, color := "terminal", "#1E66F5"
	if err := workspaceStore.Update(ctx, folder.ID, workspace.RecordUpdate{Icon: &icon, Color: &color}); err != nil {
		t.Fatalf("update folder look: %v", err)
	}
	folders, err := workspaceStore.ListFolders(ctx)
	if err != nil {
		t.Fatalf("list folder workspaces: %v", err)
	}
	if len(folders) != 1 || folders[0].Icon != icon || folders[0].Color != color || folders[0].Name != "bot" {
		t.Fatalf("unexpected folders after update: %#v", folders)
	}
}

func TestWorkspaces_DeleteFolderRemovesItsScheduledJobs(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	folder, err := workspaceStore.CreateFolder(ctx, FolderInput{LocalPath: "/tmp/folder-jobs", NodeID: "node-1"})
	if err != nil {
		t.Fatalf("create folder workspace: %v", err)
	}
	insertJob := func(id, projectID string) {
		t.Helper()
		if _, err := workspaceStore.database.ExecContext(ctx, `INSERT INTO scheduled_jobs
			(id, organization_id, project_id, node_id, name, agent_kind, prompt, cron_expression,
			 next_run_at, created_at, updated_at)
			VALUES (?, '', ?, 'node-1', 'job', 'ys', 'prompt', '0 9 * * *', 'n', 'c', 'u')`,
			id, projectID); err != nil {
			t.Fatalf("insert scheduled job: %v", err)
		}
	}
	insertJob("folder-job", folder.ID)
	insertJob("project-job", "project-1")

	if err := workspaceStore.Delete(ctx, folder.ID); err != nil {
		t.Fatalf("delete folder: %v", err)
	}
	rows, err := workspaceStore.database.QueryContext(ctx, `SELECT id FROM scheduled_jobs ORDER BY id`)
	if err != nil {
		t.Fatalf("list scheduled jobs: %v", err)
	}
	defer rows.Close()
	var left []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatalf("scan scheduled job: %v", err)
		}
		left = append(left, id)
	}
	if len(left) != 1 || left[0] != "project-job" {
		t.Fatalf("scheduled jobs left = %v, want only project-job", left)
	}
}
