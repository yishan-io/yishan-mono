package service

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func newPathReconciliationFixture(t *testing.T) (*Service, *workspacestore.Workspaces, workspace.Workspace) {
	t.Helper()
	s, store := newFolderHandler(t)
	s.deps.WorkspaceStore = store
	repoPath := filepath.Join(t.TempDir(), "original")
	if output, err := exec.Command("git", "init", repoPath).CombinedOutput(); err != nil {
		t.Fatalf("git init: %v: %s", err, output)
	}
	branch, name := "main", "My project"
	row := workspace.Record{ID: "primary-rename", OrganizationID: "org-1", ProjectID: "proj-1",
		NodeID: "node-1", Kind: "primary", Status: "active", LocalPath: repoPath,
		Branch: &branch, SourceBranch: &branch, Name: &name}
	if err := store.Create(context.Background(), &row); err != nil {
		t.Fatal(err)
	}
	ws, err := s.Open(workspace.OpenRequest{ID: row.ID, Path: repoPath, OrgID: row.OrganizationID,
		ProjectID: row.ProjectID, Kind: workspace.KindPrimary})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.WatchAndTrack(ws); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.deps.PRTracker.Stop)
	return s, store, ws
}

func TestWorkspaceOpenProject_RenamedPath(t *testing.T) {
	for _, isMissing := range []bool{false, true} {
		t.Run(map[bool]string{false: "active", true: "missing-after-hydration"}[isMissing], func(t *testing.T) {
			s, store, before := newPathReconciliationFixture(t)
			oldRow, err := store.Get(context.Background(), before.ID)
			if err != nil {
				t.Fatal(err)
			}
			newPath := filepath.Join(filepath.Dir(before.Path), "renamed")
			if err := os.Rename(before.Path, newPath); err != nil {
				t.Fatal(err)
			}
			if isMissing {
				if err := s.Hydrate(context.Background()); err != nil {
					t.Fatal(err)
				}
				broken, _ := s.GetWorkspace(before.ID)
				if broken.Health != workspace.HealthPathMissing {
					t.Fatalf("missing health = %q", broken.Health)
				}
			}
			result := callOpenProject(t, s, rpc.WorkspaceOpenProjectEntry{WorkspaceID: before.ID,
				WorktreePath: newPath, ProjectID: before.ProjectID, OrgID: before.OrgID, Kind: "primary"})
			if len(result.Errors) != 0 || len(result.Opened) != 1 {
				t.Fatalf("open result: %#v", result)
			}
			assertReconciledPath(t, s, store, before, oldRow, newPath)
		})
	}
}

func TestWorkspaceOpenProject_InvalidChangedPathPreservesState(t *testing.T) {
	for _, target := range []string{"missing", "file"} {
		t.Run(target, func(t *testing.T) {
			s, store, before := newPathReconciliationFixture(t)
			oldRow, err := store.Get(context.Background(), before.ID)
			if err != nil {
				t.Fatal(err)
			}
			invalidPath := filepath.Join(t.TempDir(), target)
			if target == "file" {
				if err := os.WriteFile(invalidPath, []byte("not a directory"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			result := callOpenProject(t, s, rpc.WorkspaceOpenProjectEntry{WorkspaceID: before.ID,
				WorktreePath: invalidPath, ProjectID: before.ProjectID, OrgID: before.OrgID, Kind: "primary"})
			if len(result.Errors) != 1 || len(result.Opened) != 0 || len(result.Skipped) != 0 {
				t.Fatalf("invalid target result = %#v", result)
			}
			after, _ := s.GetWorkspace(before.ID)
			newRow, err := store.Get(context.Background(), before.ID)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(after, before) || !reflect.DeepEqual(newRow, oldRow) {
				t.Fatal("invalid target changed prior state")
			}
			if !s.deps.Watchers.IsWatching(before.Path) {
				t.Error("prior watcher removed")
			}
		})
	}
}

func assertReconciledPath(
	t *testing.T,
	s *Service,
	store *workspacestore.Workspaces,
	before workspace.Workspace,
	oldRow workspace.Record,
	newPath string,
) {
	t.Helper()
	after, err := s.GetWorkspace(before.ID)
	if err != nil {
		t.Fatal(err)
	}
	expected := before
	expected.Path = newPath
	if !reflect.DeepEqual(after, expected) {
		t.Errorf("runtime = %#v, want %#v", after, expected)
	}
	newRow, err := store.Get(context.Background(), before.ID)
	if err != nil {
		t.Fatal(err)
	}
	oldRow.LocalPath, oldRow.UpdatedAt = newPath, newRow.UpdatedAt
	if !reflect.DeepEqual(newRow, oldRow) {
		t.Errorf("row = %#v, want %#v", newRow, oldRow)
	}
	if s.deps.Watchers.IsWatching(before.Path) {
		t.Error("old watcher remains")
	}
	if !s.deps.Watchers.IsWatching(newPath) {
		t.Error("new watcher missing")
	}
	if _, ok := s.deps.Registry.GetByPath(before.Path); ok {
		t.Error("old runtime path remains")
	}
}

func TestWorkspaceOpenProject_ChangedPathRejectsOwnershipConflict(t *testing.T) {
	for _, source := range []string{"runtime", "sqlite", "sqlite-without-runtime"} {
		for _, field := range []string{"project", "org"} {
			t.Run(source+"/"+field, func(t *testing.T) {
				s, store, before := newPathReconciliationFixture(t)
				entry := rpc.WorkspaceOpenProjectEntry{WorkspaceID: before.ID, WorktreePath: t.TempDir(),
					ProjectID: before.ProjectID, OrgID: before.OrgID, Kind: "primary"}
				if field == "project" {
					entry.ProjectID = "other-project"
				} else {
					entry.OrgID = "other-org"
				}
				switch source {
				case "runtime":
					row, _ := store.Get(context.Background(), before.ID)
					row.ProjectID, row.OrganizationID = entry.ProjectID, entry.OrgID
					if err := store.Delete(context.Background(), before.ID); err != nil {
						t.Fatal(err)
					}
					if err := store.Create(context.Background(), &row); err != nil {
						t.Fatal(err)
					}
				case "sqlite":
					s.deps.Registry.Open(workspace.Workspace{ID: before.ID, Path: before.Path,
						ProjectID: entry.ProjectID, OrgID: entry.OrgID, Kind: before.Kind, State: before.State})
				default:
					s.deps.Registry.Remove(before.ID)
				}
				assertRejectedOpenPreservesPaths(t, s, store, entry)
			})
		}
	}
}

func TestWorkspaceOpenProject_ChangedPathRejectsOccupiedDestination(t *testing.T) {
	for _, source := range []string{"runtime", "sqlite", "both"} {
		t.Run(source, func(t *testing.T) {
			s, store, before := newPathReconciliationFixture(t)
			destination := evalSymlinks(t, t.TempDir())
			if source != "sqlite" {
				if _, err := s.Open(workspace.OpenRequest{ID: "destination-owner", Path: destination,
					ProjectID: before.ProjectID, OrgID: before.OrgID}); err != nil {
					t.Fatal(err)
				}
			}
			if source != "runtime" {
				row := workspace.Record{
					ID:             "destination-owner",
					LocalPath:      destination,
					OrganizationID: before.OrgID,
					ProjectID:      before.ProjectID,
					NodeID:         "node-1",
					Kind:           "primary",
					Status:         "active",
				}
				if err := store.Create(context.Background(), &row); err != nil {
					t.Fatal(err)
				}
			}
			assertRejectedOpenPreservesPaths(t, s, store, rpc.WorkspaceOpenProjectEntry{
				WorkspaceID: before.ID,
				WorktreePath: filepath.Join(
					destination,
					".",
				),
				ProjectID: before.ProjectID,
				OrgID:     before.OrgID,
				Kind:      "primary",
			})
		})
	}
}

func assertRejectedOpenPreservesPaths(
	t *testing.T,
	s *Service,
	store *workspacestore.Workspaces,
	entry rpc.WorkspaceOpenProjectEntry,
) {
	t.Helper()
	rows, err := store.List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	runtime := s.deps.Registry.List()
	result := callOpenProject(t, s, entry)
	if len(result.Errors) != 1 || len(result.Opened) != 0 || len(result.Skipped) != 0 {
		t.Errorf("conflicting open result = %#v", result)
	}
	afterRows, err := store.List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(rows, afterRows) {
		t.Error("rejected open changed SQLite rows")
	}
	for _, before := range runtime {
		after, ok := s.deps.Registry.Get(before.ID)
		if !ok || !reflect.DeepEqual(before, after) {
			t.Errorf("runtime workspace %s changed", before.ID)
		}
	}
	if len(runtime) != len(s.deps.Registry.List()) {
		t.Error("runtime workspace count changed")
	}
}

func TestWorkspaceOpenProject_ChangedPathPreservesOmittedOwnership(t *testing.T) {
	for _, hasRuntime := range []bool{true, false} {
		t.Run(map[bool]string{true: "runtime", false: "sqlite-only"}[hasRuntime], func(t *testing.T) {
			s, store, before := newPathReconciliationFixture(t)
			if !hasRuntime {
				s.deps.Registry.Remove(before.ID)
			}
			destination := evalSymlinks(t, t.TempDir())
			result := callOpenProject(t, s, rpc.WorkspaceOpenProjectEntry{WorkspaceID: before.ID,
				WorktreePath: destination, Kind: "primary"})
			if len(result.Errors) != 0 || len(result.Opened) != 1 {
				t.Fatalf("open = %#v", result)
			}
			after, _ := s.GetWorkspace(before.ID)
			row, err := store.Get(context.Background(), before.ID)
			if err != nil {
				t.Fatal(err)
			}
			if after.ProjectID != before.ProjectID || after.OrgID != before.OrgID ||
				row.ProjectID != before.ProjectID || row.OrganizationID != before.OrgID {
				t.Fatalf("ownership lost: runtime=%#v row=%#v", after, row)
			}
		})
	}
}

func TestWorkspaceOpenProject_ChangedPathReconcilesMissingMetadata(t *testing.T) {
	for _, source := range []string{"runtime", "sqlite", "both"} {
		t.Run(source, func(t *testing.T) {
			s, store, before := newPathReconciliationFixture(t)
			if source != "sqlite" {
				s.deps.Registry.Remove(before.ID)
				s.deps.Registry.Open(workspace.Workspace{ID: before.ID, Path: before.Path,
					Kind: before.Kind, State: before.State})
			}
			if source != "runtime" {
				row, err := store.Get(context.Background(), before.ID)
				if err != nil {
					t.Fatal(err)
				}
				row.ProjectID, row.OrganizationID = "", ""
				if err := store.Delete(context.Background(), before.ID); err != nil {
					t.Fatal(err)
				}
				if err := store.Create(context.Background(), &row); err != nil {
					t.Fatal(err)
				}
			}
			result := callOpenProject(t, s, rpc.WorkspaceOpenProjectEntry{WorkspaceID: before.ID,
				WorktreePath: t.TempDir(), ProjectID: before.ProjectID, OrgID: before.OrgID, Kind: "primary"})
			if len(result.Errors) != 0 || len(result.Opened) != 1 {
				t.Fatalf("open = %#v", result)
			}
			after, _ := s.GetWorkspace(before.ID)
			if after.ProjectID != before.ProjectID || after.OrgID != before.OrgID {
				t.Fatalf("missing metadata not reconciled: %#v", after)
			}
		})
	}
}
