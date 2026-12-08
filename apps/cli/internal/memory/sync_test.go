package memory

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
)

func savePhrase(t *testing.T, f *serviceFixture, target Target, title string) entry.Entry {
	t.Helper()
	req := saveRequest(target, title)
	req.Body = title + " mentions lavender."
	saved, err := f.svc.Save(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	return saved
}

func searchScopes(t *testing.T, f *serviceFixture, req SearchRequest) map[string]bool {
	t.Helper()
	req.Query = "lavender"
	results, err := f.svc.Search(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	scopes := map[string]bool{}
	for _, r := range results {
		scopes[r.Scope] = true
	}
	return scopes
}

func TestSearch_HonorsRemoteHost(t *testing.T) {
	f := newServiceFixture(t)
	savePhrase(t, f, userTarget, "User rule")
	savePhrase(t, f, projectTarget, "Project rule")

	session := searchScopes(t, f, SearchRequest{ProjectID: "p1"})
	if !session["user"] || !session["project"] || len(session) != 2 {
		t.Fatalf("session search scopes = %v", session)
	}
	remote := searchScopes(t, f, SearchRequest{ProjectID: "p1", RemoteHost: true})
	if remote["user"] || !remote["project"] || len(remote) != 1 {
		t.Fatalf("remote host search scopes = %v", remote)
	}
}

func TestSearch_PicksUpHandEditsInUserMemory(t *testing.T) {
	f := newServiceFixture(t)
	saved := savePhrase(t, f, userTarget, "Tone")
	dir := filepath.Join(f.home, "user")
	saved.Body, saved.Title = "Now it says marjoram.", "Edited by hand"
	if err := entry.Save(dir, saved); err != nil {
		t.Fatal(err)
	}
	results, err := f.svc.Search(context.Background(), SearchRequest{Query: "marjoram"})
	if err != nil || len(results) != 1 || results[0].Title != "Edited by hand" {
		t.Fatalf("Search after a hand edit = %+v, %v", results, err)
	}
	indexFile, _ := os.ReadFile(filepath.Join(dir, entry.IndexFileName))
	if !strings.Contains(string(indexFile), "Edited by hand") {
		t.Fatalf("INDEX.md not refreshed: %s", indexFile)
	}
}

func TestReconcile_IndexesAllScopesAndRefreshesIndexFiles(t *testing.T) {
	f := newServiceFixture(t)
	projectDir := f.projectDir
	userDir := filepath.Join(f.home, "user")
	for _, dir := range []string{projectDir, userDir} {
		e := entry.Entry{Slug: "hand-made", Type: entry.TypeConvention, Title: "Hand made", Created: "2026-12-01",
			Updated: "2026-12-01", Status: entry.StatusActive, Body: "Written while lavender bloomed."}
		if err := entry.Save(dir, e); err != nil {
			t.Fatal(err)
		}
	}
	result, err := f.svc.Reconcile([]index.WorkspaceRef{{WorktreePath: f.worktree, ProjectID: "p1"}}, nil)
	if err != nil || result.Inserted != 2 {
		t.Fatalf("Reconcile = %+v, %v", result, err)
	}
	for _, dir := range []string{projectDir, userDir} {
		if _, err := os.Stat(filepath.Join(dir, entry.IndexFileName)); err != nil {
			t.Fatalf("INDEX.md missing in %s: %v", dir, err)
		}
	}
	scopes := searchScopes(t, f, SearchRequest{ProjectID: "p1"})
	if !scopes["user"] || !scopes["project"] {
		t.Fatalf("search after Reconcile = %v", scopes)
	}
}

func TestSearch_FollowsHandEditsOfProjectEntries(t *testing.T) {
	f := newServiceFixture(t)
	saved := savePhrase(t, f, projectTarget, "Project rule")
	if err := os.Remove(filepath.Join(f.projectDir, saved.Slug+entry.FileExt)); err != nil {
		t.Fatal(err)
	}
	if scopes := searchScopes(t, f, SearchRequest{ProjectID: "p1"}); len(scopes) != 0 {
		t.Fatalf("deleted entry still found: %v", scopes)
	}
	indexFile, _ := os.ReadFile(filepath.Join(f.projectDir, entry.IndexFileName))
	if strings.Contains(string(indexFile), saved.Slug) {
		t.Fatalf("INDEX.md still lists the deleted entry: %s", indexFile)
	}
}

func TestLegacyEntryDirIsNotIndexedAsDocuments(t *testing.T) {
	f := newServiceFixture(t)
	legacy := filepath.Join(f.contextRoot, "memory")
	e := entry.Entry{Slug: "old", Type: entry.TypeDecision, Title: "Old", Created: "2026-12-01",
		Updated: "2026-12-01", Status: entry.StatusActive, Body: "Left behind by thyme."}
	if err := entry.Save(legacy, e); err != nil {
		t.Fatal(err)
	}
	f.svc.OnWorkspaceFilesChanged(f.worktree, "p1", []string{filepath.Join(".my-context", "memory", "old.md")})
	if _, err := f.svc.Reconcile([]index.WorkspaceRef{{WorktreePath: f.worktree, ProjectID: "p1"}}, nil); err != nil {
		t.Fatal(err)
	}
	if results, err := f.svc.Search(context.Background(), SearchRequest{Query: "thyme"}); err != nil ||
		len(results) != 0 {
		t.Fatalf("Search = %+v, %v; want the legacy directory left out", results, err)
	}
}
