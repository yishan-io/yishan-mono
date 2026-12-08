package layouttest

import (
	"path/filepath"
	"testing"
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
