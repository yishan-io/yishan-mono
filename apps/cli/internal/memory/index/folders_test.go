package index

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func writeFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func searchPaths(t *testing.T, db *DB, query string) []string {
	t.Helper()
	results, err := db.SearchMemory(SearchInput{Query: query, Limit: 50})
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, result := range results {
		paths = append(paths, result.Path)
	}
	slices.Sort(paths)
	return paths
}

func TestReconcileFolders_IndexesVisibleMarkdownOnly(t *testing.T) {
	db := openTestDB(t)
	vault := t.TempDir()
	writeFile(t, filepath.Join(vault, "zebra.md"), "zebra note")
	writeFile(t, filepath.Join(vault, "deep", "nested", "zebra.md"), "zebra nested")
	writeFile(t, filepath.Join(vault, ".obsidian", "zebra.md"), "zebra settings")
	writeFile(t, filepath.Join(vault, ".trash", "zebra.md"), "zebra trashed")
	writeFile(t, filepath.Join(vault, "deep", ".hidden", "zebra.md"), "zebra hidden")
	writeFile(t, filepath.Join(vault, ".zebra.md"), "zebra hidden file")
	writeFile(t, filepath.Join(vault, "zebra.txt"), "zebra text")
	writeFile(t, filepath.Join(vault, "big.md"), "zebra "+strings.Repeat("x", maxFolderFileSize))

	statuses, err := db.ReconcileFolders([]FolderRef{{Dir: vault, ProjectID: "p1"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(statuses) != 1 || statuses[0] != (FolderStatus{Dir: vault, Files: 2}) {
		t.Fatalf("statuses = %+v", statuses)
	}
	want := []string{filepath.Join(vault, "deep", "nested", "zebra.md"), filepath.Join(vault, "zebra.md")}
	if got := searchPaths(t, db, "zebra"); !slices.Equal(got, want) {
		t.Fatalf("paths = %v", got)
	}
	results, err := db.SearchMemory(SearchInput{Query: "note", ProjectID: "p1"})
	if err != nil || len(results) != 1 || results[0].Folder != vault || results[0].Source != SourceFolder {
		t.Fatalf("results = %+v, %v", results, err)
	}
}

func TestReconcileFolders_FollowsChangesAndRemovals(t *testing.T) {
	db := openTestDB(t)
	vault, other := t.TempDir(), t.TempDir()
	note := filepath.Join(vault, "note.md")
	writeFile(t, note, "alpha")
	writeFile(t, filepath.Join(vault, "gone.md"), "alpha gone")
	writeFile(t, filepath.Join(other, "other.md"), "alpha other")
	folders := []FolderRef{{Dir: vault, User: true}, {Dir: other, ProjectID: "p1"}}
	if _, err := db.ReconcileFolders(folders); err != nil {
		t.Fatal(err)
	}

	writeFile(t, note, "bravo")
	later := time.Now().Add(time.Hour) // after the row's indexed_at
	if err := os.Chtimes(note, later, later); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(vault, "gone.md")); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ReconcileFolders(folders[:1]); err != nil {
		t.Fatal(err)
	}
	if got := searchPaths(t, db, "bravo"); !slices.Equal(got, []string{note}) {
		t.Fatalf("changed file: %v", got)
	}
	if got := searchPaths(t, db, "alpha"); len(got) != 0 {
		t.Fatalf("deleted file and unlinked folder still indexed: %v", got)
	}
}

func TestReconcileFolders_ReportsAMissingFolderAndIndexesTheRest(t *testing.T) {
	db := openTestDB(t)
	vault := t.TempDir()
	writeFile(t, filepath.Join(vault, "note.md"), "charlie")
	file := filepath.Join(vault, "note.md")
	missing := filepath.Join(vault, "missing")
	statuses, err := db.ReconcileFolders([]FolderRef{{Dir: missing}, {Dir: file}, {Dir: vault}})
	if err != nil {
		t.Fatal(err)
	}
	problems := []string{statuses[0].Problem, statuses[1].Problem, statuses[2].Problem}
	if !slices.Equal(problems, []string{FolderMissing, FolderNotDirectory, ""}) || statuses[2].Files != 1 {
		t.Fatalf("statuses = %+v", statuses)
	}
}

func TestReconcile_KeepsFolderDocuments(t *testing.T) {
	db := openTestDB(t)
	vault := t.TempDir()
	writeFile(t, filepath.Join(vault, "note.md"), "delta")
	if _, err := db.ReconcileFolders([]FolderRef{{Dir: vault}}); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Reconcile(ReconcileInput{}); err != nil {
		t.Fatal(err)
	}
	if got := searchPaths(t, db, "delta"); len(got) != 1 {
		t.Fatalf("a full reconcile dropped folder documents: %v", got)
	}
}

func TestDocumentAt(t *testing.T) {
	db := openTestDB(t)
	vault := t.TempDir()
	note := filepath.Join(vault, "note.md")
	writeFile(t, note, "echo")
	if _, err := db.ReconcileFolders([]FolderRef{{Dir: vault, User: true}}); err != nil {
		t.Fatal(err)
	}
	doc, found, err := db.DocumentAt(note)
	if err != nil || !found || doc != (Document{Path: note, Source: SourceFolder, Folder: vault, User: true}) {
		t.Fatalf("document = %+v, %v, %v", doc, found, err)
	}
	if _, found, err := db.DocumentAt(filepath.Join(vault, "other.md")); found || err != nil {
		t.Fatalf("unindexed path: %v, %v", found, err)
	}
}
