package layouttest

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// WriteLegacyHome writes a Yishan 0.27 home (layout 0): the default profile
// with one account and a database that lists the given workspace paths, the
// 0.27 user memory, a project MEMORY.md and task contexts.
func WriteLegacyHome(t *testing.T, home string, workspaces ...string) {
	t.Helper()
	profile := filepath.Join(home, "profiles", "default")
	account := filepath.Join(profile, "accounts", "u1")
	WriteDatabase(t, account, workspaces...)
	WriteFile(t, filepath.Join(profile, "credential.yaml"), "user_id: u1\n")
	WriteFile(t, filepath.Join(profile, "daemon.id"), "node-1")
	WriteFile(t, filepath.Join(profile, "daemon.settings.json"), "{}")
	WriteFile(t, filepath.Join(profile, "token-usage-model-pricing.json"), "prices")
	WriteFile(t, filepath.Join(profile, "logs", "system.log"), "log")
	WriteFile(t, filepath.Join(account, "task-templates.json"), "templates")
	WriteFile(t, filepath.Join(account, "yishan-before-repair.db"), "old backup")
	WriteFile(t, filepath.Join(home, "memory", "PERSONA.md"), "# Developer Persona\n")
	WriteFile(t, filepath.Join(home, "contexts", "acme", "app", "MEMORY.md"), "# Project Memory\n")
	WriteFile(t, filepath.Join(home, "contexts", "acme", "app", "task-context", "t1", "plan.md"), "# Plan\n")
	WriteFile(t, filepath.Join(home, "contexts", "local-tasks", "t2", "notes.md"), "a note\n")
	WriteFile(t, filepath.Join(home, "contexts", "local-tasks", "t2", ".local-task-document.lock"), "")
}

// WriteClone writes a clone of the user whose .my-context is a real
// directory with a 0.27 MEMORY.md, and returns the clone.
func WriteClone(t *testing.T, dir string) string {
	t.Helper()
	WriteFile(t, filepath.Join(dir, ".my-context", "MEMORY.md"),
		"# Project Memory\n\n## Decisions\n\n- 2026-11-02 — Squash merge on main.\n")
	WriteFile(t, filepath.Join(dir, ".my-context", "MEMORY.md.lock"), "")
	return dir
}

// LinkContext writes a worktree whose .my-context links to target, which
// holds a 0.27 MEMORY.md, and returns the worktree.
func LinkContext(t *testing.T, worktree, target string) string {
	t.Helper()
	WriteFile(t, filepath.Join(target, "MEMORY.md"), "## Decisions\n\n- Keep the linked context.\n")
	Symlink(t, target, filepath.Join(worktree, ".my-context"))
	return worktree
}

// Symlink makes link point at target, creating the link's directory.
func Symlink(t *testing.T, target, link string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(link), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
}

// WriteLayout1Home writes the files of a home with the 0.28 layout under
// userHome, without its marker: project p1 with a worktree that links
// contexts/acme/app, project p2 with only contexts/p2, each with entries in
// the context root's memory/.
func WriteLayout1Home(t *testing.T, userHome string) string {
	t.Helper()
	home := filepath.Join(userHome, ".yishan")
	worktree := filepath.Join(home, "worktrees", "acme", "app", "main")
	appContext := filepath.Join(home, "contexts", "acme", "app")
	Symlink(t, appContext, filepath.Join(worktree, ".my-context"))
	dataDir := filepath.Join(home, "data")
	WriteDatabase(t, dataDir, worktree)
	AddProject(t, dataDir, "p2")
	WriteEntries(t, filepath.Join(appContext, "memory"), "squash-merge-on-main")
	WriteEntries(t, filepath.Join(home, "contexts", "p2", "memory"), "release-from-tags")
	return home
}

// WriteEntries writes memory entries with the given slugs, and their
// INDEX.md, into dir.
func WriteEntries(t *testing.T, dir string, slugs ...string) {
	t.Helper()
	var entries []entry.Entry
	for _, slug := range slugs {
		e := entry.Entry{Slug: slug, Type: entry.TypeDecision, Title: "Title of " + slug, Created: "2026-12-01",
			Updated: "2026-12-01", Status: entry.StatusActive, Body: "Decided under the walnut tree."}
		if err := entry.Save(dir, e); err != nil {
			t.Fatal(err)
		}
		entries = append(entries, e)
	}
	if err := entry.WriteIndex(dir, entries); err != nil {
		t.Fatal(err)
	}
}

// Backup records what a step backs up.
type Backup struct {
	Saved  []string
	Marked []string
}

func (b *Backup) Save(paths ...string) error {
	b.Saved = append(b.Saved, paths...)
	return nil
}

func (b *Backup) Created(paths ...string) error {
	b.Marked = append(b.Marked, paths...)
	return nil
}

// Apply plans step on home and applies it, and returns what it reported.
func Apply(t *testing.T, step layouts.Step, home string) *Report {
	t.Helper()
	plan, err := step.Plan(home)
	if err != nil {
		t.Fatal(err)
	}
	report := &Report{}
	if err := plan.Apply(context.Background(), &Backup{}, report); err != nil {
		t.Fatal(err)
	}
	return report
}
