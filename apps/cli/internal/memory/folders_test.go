package memory

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/preferences"
)

// memoryPreferences is an in-memory preferences store.
type memoryPreferences map[string]json.RawMessage

func (m memoryPreferences) Get(_ context.Context, scope, key string) (preferences.Preference, error) {
	value, ok := m[scope+"/"+key]
	return preferences.Preference{Found: ok, Value: value}, nil
}

func (m memoryPreferences) Set(_ context.Context, scope, key string, value json.RawMessage, _ bool) (
	preferences.Preference, error) {
	m[scope+"/"+key] = value
	return preferences.Preference{Found: true, Value: value}, nil
}

func writeNote(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

// snapshotDir records every file and directory under dir with its size,
// mode and modification time, and every file's content.
func snapshotDir(t *testing.T, dir string) map[string]string {
	t.Helper()
	snapshot := map[string]string{}
	err := filepath.WalkDir(dir, func(path string, item fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := item.Info()
		if err != nil {
			return err
		}
		state := info.Mode().String() + " " + info.ModTime().String()
		if !item.IsDir() {
			body, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			state += " " + string(body)
		}
		snapshot[path] = state
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return snapshot
}

func newFolderFixture(t *testing.T) (*serviceFixture, memoryPreferences) {
	t.Helper()
	f := newServiceFixture(t)
	prefs := memoryPreferences{}
	f.svc.preferences = prefs
	f.svc.now = time.Now
	return f, prefs
}

func searchFolder(t *testing.T, svc *Service, req SearchRequest) []string {
	t.Helper()
	results, err := svc.Search(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, result := range results {
		if result.Source == index.SourceFolder {
			paths = append(paths, result.Path)
		}
	}
	slices.Sort(paths)
	return paths
}

func TestSetFolders_IndexesAndPersistsBothScopes(t *testing.T) {
	f, prefs := newFolderFixture(t)
	ctx := context.Background()
	userVault, projectVault := t.TempDir(), t.TempDir()
	userNote, projectNote := filepath.Join(userVault, "u.md"), filepath.Join(projectVault, "p.md")
	writeNote(t, userNote, "kiwi from the user vault")
	writeNote(t, projectNote, "kiwi from the project vault")

	if _, err := f.svc.SetFolders(ctx, Target{Scope: ScopeUser}, []string{userVault + "/"}); err != nil {
		t.Fatal(err)
	}
	views, err := f.svc.SetFolders(ctx, Target{Scope: ScopeProject, ProjectID: "p1"}, []string{projectVault})
	if err != nil {
		t.Fatal(err)
	}
	want := []FolderView{
		{Scope: ScopeUser, Path: userVault, Files: 1},
		{Scope: ScopeProject, ProjectID: "p1", Path: projectVault, Files: 1},
	}
	if !slices.Equal(views, want) {
		t.Fatalf("views = %+v", views)
	}
	if got := searchFolder(t, f.svc, SearchRequest{Query: "kiwi", ProjectID: "p1"}); len(got) != 2 {
		t.Fatalf("local session: %v", got)
	}
	if got := searchFolder(t, f.svc, SearchRequest{Query: "kiwi", ProjectID: "p1", RemoteHost: true}); !slices.Equal(
		got, []string{projectNote}) {
		t.Fatalf("remote host sees user folders: %v", got)
	}
	if got := searchFolder(t, f.svc, SearchRequest{Query: "kiwi", ProjectID: "bare"}); !slices.Equal(
		got, []string{userNote}) {
		t.Fatalf("another project sees p1's folder: %v", got)
	}

	// A new service reads the stored lists back.
	reopened, err := NewService(Deps{DBPath: filepath.Join(t.TempDir(), "m.db"), Preferences: prefs})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = reopened.Close() })
	if got := reopened.Folders(); !slices.Equal(got, want) {
		t.Fatalf("reopened folders = %+v", got)
	}
}

func TestSetFolders_RemovingAFolderDropsItsDocuments(t *testing.T) {
	f, _ := newFolderFixture(t)
	ctx := context.Background()
	vault := t.TempDir()
	writeNote(t, filepath.Join(vault, "n.md"), "lime")
	if _, err := f.svc.SetFolders(ctx, Target{Scope: ScopeUser}, []string{vault}); err != nil {
		t.Fatal(err)
	}
	views, err := f.svc.SetFolders(ctx, Target{Scope: ScopeUser}, nil)
	if err != nil || len(views) != 0 {
		t.Fatalf("views = %+v, %v", views, err)
	}
	if got := searchFolder(t, f.svc, SearchRequest{Query: "lime"}); len(got) != 0 {
		t.Fatalf("removed folder still indexed: %v", got)
	}
}

func TestSetFolders_ReportsAMissingFolder(t *testing.T) {
	f, _ := newFolderFixture(t)
	vault := t.TempDir()
	missing := filepath.Join(t.TempDir(), "gone")
	writeNote(t, filepath.Join(vault, "n.md"), "mango")
	views, err := f.svc.SetFolders(context.Background(), Target{Scope: ScopeUser}, []string{missing, vault})
	if err != nil {
		t.Fatal(err)
	}
	if views[0].Problem != index.FolderMissing || views[1].Problem != "" || views[1].Files != 1 {
		t.Fatalf("views = %+v", views)
	}
}

func TestSetFolders_RefusesBadFolders(t *testing.T) {
	f, _ := newFolderFixture(t)
	ctx := context.Background()
	vault := t.TempDir()
	if _, err := f.svc.SetFolders(ctx, Target{Scope: ScopeUser}, []string{vault}); err != nil {
		t.Fatal(err)
	}
	home, err := config.HomeDir()
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		target Target
		paths  []string
		want   error
	}{
		{Target{Scope: ScopeUser}, []string{"notes"}, ErrInvalidFolder},
		{Target{Scope: ScopeUser}, []string{filepath.Join(home, "contexts")}, ErrInvalidFolder},
		{Target{Scope: ScopeUser}, []string{filepath.Join(t.TempDir(), ".my-context", "notes")}, ErrInvalidFolder},
		{Target{Scope: ScopeProject, ProjectID: "p1"}, []string{filepath.Join(vault, "sub")}, ErrInvalidFolder},
		{Target{Scope: ScopeProject, ProjectID: "p1"}, []string{filepath.Dir(vault)}, ErrInvalidFolder},
		{Target{Scope: ScopeProject, ProjectID: "nope"}, []string{t.TempDir()}, ErrInvalidTarget},
		{Target{Scope: "org"}, []string{t.TempDir()}, ErrInvalidTarget},
		{Target{Scope: ScopeUser}, slices.Repeat([]string{vault}, maxLinkedFolders+1), ErrInvalidFolder},
	}
	for _, test := range cases {
		if _, err := f.svc.SetFolders(ctx, test.target, test.paths); !errors.Is(err, test.want) {
			t.Errorf("%+v %v: err = %v, want %v", test.target, test.paths, err, test.want)
		}
	}
	if got := f.svc.Folders(); len(got) != 1 || got[0].Path != vault {
		t.Fatalf("a refused change was kept: %+v", got)
	}
}

func TestReadDocument_OnlyIndexedDocumentsOfTheSessionScopes(t *testing.T) {
	f, _ := newFolderFixture(t)
	ctx := context.Background()
	userVault, projectVault := t.TempDir(), t.TempDir()
	userNote, projectNote := filepath.Join(userVault, "u.md"), filepath.Join(projectVault, "p.md")
	writeNote(t, userNote, "user body")
	writeNote(t, projectNote, "project body")
	writeNote(t, filepath.Join(projectVault, ".obsidian", "app.md"), "settings")
	if _, err := f.svc.SetFolders(ctx, Target{Scope: ScopeUser}, []string{userVault}); err != nil {
		t.Fatal(err)
	}
	projectTarget := Target{Scope: ScopeProject, ProjectID: "p1"}
	if _, err := f.svc.SetFolders(ctx, projectTarget, []string{projectVault}); err != nil {
		t.Fatal(err)
	}
	doc, err := f.svc.ReadDocument(ctx, ReadDocumentRequest{Path: projectNote, ProjectID: "p1"})
	if err != nil || doc != (DocumentView{Path: projectNote, Source: index.SourceFolder, Folder: projectVault,
		Body: "project body"}) {
		t.Fatalf("doc = %+v, %v", doc, err)
	}
	refused := []ReadDocumentRequest{
		{Path: userNote, ProjectID: "p1", RemoteHost: true},
		{Path: projectNote, ProjectID: "bare"},
		{Path: filepath.Join(projectVault, ".obsidian", "app.md")},
		{Path: filepath.Join(projectVault, "missing.md")},
	}
	for _, req := range refused {
		if _, err := f.svc.ReadDocument(ctx, req); !errors.Is(err, ErrDocumentNotFound) {
			t.Errorf("%+v: err = %v", req, err)
		}
	}
}

// TestLinkedFoldersAreNeverWritten runs everything that touches linked
// folders and checks that not a byte, name or time changed in them.
func TestLinkedFoldersAreNeverWritten(t *testing.T) {
	f, _ := newFolderFixture(t)
	ctx := context.Background()
	vault := t.TempDir()
	writeNote(t, filepath.Join(vault, "note.md"), "papaya")
	writeNote(t, filepath.Join(vault, "archive", "old.md"), "papaya archived")
	writeNote(t, filepath.Join(vault, "tasks", "t.md"), "papaya task")
	writeNote(t, filepath.Join(vault, ".obsidian", "workspace.json"), "{}")
	before := snapshotDir(t, vault)

	if _, err := f.svc.SetFolders(ctx, Target{Scope: ScopeProject, ProjectID: "p1"}, []string{vault}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.Reconcile([]index.WorkspaceRef{{WorktreePath: f.worktree, ProjectID: "p1"}}, nil); err != nil {
		t.Fatal(err)
	}
	f.svc.folderSyncedAt = time.Time{} // make the search sync again
	if got := searchFolder(t, f.svc, SearchRequest{Query: "papaya", ProjectID: "p1"}); len(got) != 3 {
		t.Fatalf("search = %v", got)
	}
	if _, err := f.svc.ReadDocument(ctx, ReadDocumentRequest{Path: filepath.Join(vault, "note.md")}); err != nil {
		t.Fatal(err)
	}
	for _, scope := range f.svc.CurationScopes(ctx) {
		if isWithin(scope.Dir, vault) || scope.ContextRoot != "" && isWithin(scope.ContextRoot, vault) {
			t.Fatalf("curation scope inside a linked folder: %+v", scope)
		}
	}
	if pending := f.svc.PendingArchives(f.contextRoot); slices.ContainsFunc(pending, func(path string) bool {
		return strings.HasPrefix(path, vault)
	}) {
		t.Fatalf("archives of a linked folder pending: %v", pending)
	}
	if after := snapshotDir(t, vault); !maps.Equal(before, after) {
		t.Fatalf("linked folder changed:\nbefore %v\nafter  %v", before, after)
	}
}
