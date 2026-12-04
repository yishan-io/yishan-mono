package memory

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/legacy"
)

// newSandboxFixture is newServiceFixture with the user and project scopes in
// a sandbox of their own, as a development profile has.
func newSandboxFixture(t *testing.T) (*serviceFixture, string) {
	t.Helper()
	f := newServiceFixture(t)
	sandbox := t.TempDir()
	svc, err := NewService(Deps{
		DBPath:  filepath.Join(t.TempDir(), "memory.db"),
		UserDir: filepath.Join(sandbox, "user"), OrgsDir: filepath.Join(sandbox, "orgs"),
		ProjectsDir: filepath.Join(sandbox, "projects"),
		Projects:    fakeProjects{"p1": {OrgID: "o1", ContextRoot: f.contextRoot}},
		Now:         func() time.Time { return f.today },
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	f.svc = svc
	withWorkspaceSources(f)
	return f, sandbox
}

func TestSandboxKeepsProjectEntriesOutOfTheContextDirectory(t *testing.T) {
	f, sandbox := newSandboxFixture(t)
	ctx := context.Background()
	saved, err := f.svc.Save(ctx, saveRequest(projectTarget, "Squash merge on main"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(entry.Path(filepath.Join(sandbox, "projects", "p1"), saved.Slug)); err != nil {
		t.Fatalf("sandbox entry: %v", err)
	}
	if _, err := os.Stat(filepath.Join(f.contextRoot, "memory")); !os.IsNotExist(err) {
		t.Fatalf("the sandbox wrote into the context directory: %v", err)
	}
	if _, err := f.svc.entryDir(ctx, Target{Scope: ScopeProject, ProjectID: "../p1"}); err == nil {
		t.Fatal("a project id naming another directory passed")
	}
}

func TestSandboxIndexesItsOwnProjectEntriesOnly(t *testing.T) {
	f, sandbox := newSandboxFixture(t)
	shared := entry.Entry{Slug: "shared", Type: entry.TypeConvention, Title: "Shared", Created: "2026-12-01",
		Updated: "2026-12-01", Status: entry.StatusActive, Body: "Written by the default profile."}
	if err := entry.Save(filepath.Join(f.contextRoot, "memory"), shared); err != nil {
		t.Fatal(err)
	}
	own := shared
	own.Slug, own.Body = "own", "Written in the sandbox."
	if err := entry.Save(filepath.Join(sandbox, "projects", "p1"), own); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.ReconcileAll(context.Background()); err != nil {
		t.Fatal(err)
	}
	results, err := f.svc.Search(context.Background(), SearchRequest{Query: "written", ProjectID: "p1"})
	if err != nil || len(results) != 1 || results[0].Slug != "own" {
		t.Fatalf("results = %+v, %v", results, err)
	}
	if _, err := os.Stat(filepath.Join(f.contextRoot, "memory", entry.IndexFileName)); !os.IsNotExist(err) {
		t.Fatalf("the sandbox rewrote the shared INDEX.md: %v", err)
	}
}

func TestSandboxLeavesLegacyFilesAndArchivesAlone(t *testing.T) {
	f, sandbox := newSandboxFixture(t)
	legacyFile := filepath.Join(f.contextRoot, legacy.ProjectFileName)
	if err := os.WriteFile(legacyFile, []byte("## Decisions\n- 2026-01-01 Squash merge.\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	f.svc.MigrateLegacy(context.Background())
	if _, err := os.Stat(legacyFile); err != nil {
		t.Fatalf("the sandbox migrated the shared MEMORY.md: %v", err)
	}
	scopes := f.svc.CurationScopes(context.Background())
	if len(scopes) != 3 || scopes[1].ContextRoot != "" || scopes[1].Dir != filepath.Join(sandbox, "projects", "p1") ||
		scopes[2].Dir != filepath.Join(sandbox, "orgs", "o1") {
		t.Fatalf("scopes = %+v", scopes)
	}
}
