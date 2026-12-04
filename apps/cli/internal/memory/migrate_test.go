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

func writeLegacyFile(t *testing.T, path string, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func withWorkspaceSources(f *serviceFixture) {
	f.svc.sources = func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error) {
		return []index.WorkspaceRef{{WorktreePath: f.worktree, ProjectID: "p1"}}, nil, nil
	}
}

func TestMigrateLegacy_TurnsMemoryAndPersonaIntoEntriesOnce(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	ctx := context.Background()
	projectFile := filepath.Join(f.contextRoot, "MEMORY.md")
	writeLegacyFile(t, projectFile, "# Project Memory\n\n## Decisions\n\n- 2026-11-02 — Squash merge on main. "+
		"Why: linear history.\n\n## Durable Discoveries\n\n- [Invariant] 2026-11-03 — The daemon owns memory.\n")
	writeLegacyFile(t, projectFile+".lock", "")
	personaFile := filepath.Join(f.home, "memory", "PERSONA.md")
	writeLegacyFile(t, personaFile, "# Developer Persona\n\n## Communication Style\n\n- Replies in Chinese\n")
	if err := os.MkdirAll(filepath.Join(f.home, "memory", "global"), 0o755); err != nil {
		t.Fatal(err)
	}

	f.svc.MigrateLegacy(ctx)

	project, _ := f.svc.List(ctx, projectTarget, false)
	if len(project) != 2 || project[0].Slug != "invariant-the-daemon-owns-memory" ||
		project[1].Created != "2026-11-02" || project[1].Type != entry.TypeDecision ||
		project[1].Source != "migration: MEMORY.md (Decisions)" {
		t.Fatalf("project entries = %+v", project)
	}
	user, _ := f.svc.List(ctx, userTarget, false)
	if len(user) != 1 || user[0].Type != entry.TypePreference || user[0].Created != "2026-12-04" {
		t.Fatalf("user entries = %+v", user)
	}
	for _, path := range []string{projectFile + ".migrated", filepath.Join(f.home, "user", "PERSONA.md.migrated")} {
		if _, err := os.Stat(path); err != nil {
			t.Errorf("%s: %v", path, err)
		}
	}
	// The 0.27 user memory directory is gone; the persona's copy moved along.
	for _, path := range []string{projectFile, projectFile + ".lock", filepath.Join(f.home, "memory")} {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Errorf("%s still exists: %v", path, err)
		}
	}
	changes, _ := f.svc.History(ctx, projectTarget, 0, 0)
	if len(changes) != 2 || changes[0].Actor != ActorMigration || changes[0].BatchID != changes[1].BatchID {
		t.Fatalf("history = %+v", changes)
	}

	f.svc.MigrateLegacy(ctx)
	if again, _ := f.svc.List(ctx, projectTarget, false); len(again) != 2 {
		t.Fatalf("second run made %d entries", len(again))
	}
}

func TestMigrateLegacy_LeavesTheFileWhenItCannotWrite(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	projectFile := filepath.Join(f.contextRoot, "MEMORY.md")
	writeLegacyFile(t, projectFile, "## Decisions\n\n- First rule\n- Second rule\n")
	// A file where the memory directory belongs makes every write fail.
	writeLegacyFile(t, filepath.Join(f.contextRoot, "memory"), "not a directory")

	f.svc.MigrateLegacy(context.Background())

	if data, err := os.ReadFile(projectFile); err != nil || !strings.Contains(string(data), "First rule") {
		t.Fatalf("MEMORY.md after a failed migration = %q, %v", data, err)
	}
	if _, err := os.Stat(projectFile + ".migrated"); !os.IsNotExist(err) {
		t.Fatalf("a failed migration renamed the file: %v", err)
	}
}
