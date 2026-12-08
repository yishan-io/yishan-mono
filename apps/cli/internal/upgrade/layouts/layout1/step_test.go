package layout1

import (
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

func TestStepLeavesTheContextsOfTheDefaultHomeToIt(t *testing.T) {
	userHome := layouttest.UserHome(t)
	devHome := filepath.Join(userHome, ".yishan-dev")
	realContext := filepath.Join(userHome, ".yishan", "contexts", "acme", "app")
	clone := layouttest.LinkContext(t, filepath.Join(userHome, "code", "app"), realContext)
	ownWorktree := layouttest.LinkContext(t, filepath.Join(devHome, "worktrees", "acme", "app", "main"),
		filepath.Join(devHome, "contexts", "acme", "app"))
	layouttest.WriteDatabase(t, filepath.Join(devHome, "data"), clone, ownWorktree)

	if report := layouttest.Apply(t, Step, devHome); len(report.FailLines) != 0 {
		t.Fatalf("report = %+v", report)
	}

	if !layouts.Exists(filepath.Join(realContext, "MEMORY.md")) ||
		layouts.Exists(filepath.Join(realContext, "memory")) {
		t.Fatal("the dev home converted the memory of the default home")
	}
	if !layouts.Exists(filepath.Join(devHome, "contexts", "acme", "app", "MEMORY.md.migrated")) {
		t.Fatal("the dev home did not convert its own context")
	}
}

func TestStepLeavesTheContextOfADeletedTask(t *testing.T) {
	home := filepath.Join(layouttest.UserHome(t), ".yishan")
	layouttest.WriteLegacyHome(t, home)
	orphan := filepath.Join(home, "contexts", "local-tasks", "deleted", "notes.md")
	layouttest.WriteFile(t, orphan, "kept\n")

	report := layouttest.Apply(t, Step, home)

	if len(report.WarnLines) != 1 || !strings.Contains(report.WarnLines[0], "no longer exists") {
		t.Fatalf("warnings = %q", report.WarnLines)
	}
	if layouttest.ReadFile(t, orphan) != "kept\n" {
		t.Fatal("the deleted task's context moved")
	}
	if !layouts.Exists(filepath.Join(home, "data", "tasks", "2026-11", "t2", "notes.md")) {
		t.Fatal("the other task's context did not move")
	}
}

func TestStepMovesTheShallowestContextOfATask(t *testing.T) {
	home := filepath.Join(layouttest.UserHome(t), ".yishan")
	layouttest.WriteLegacyHome(t, home)
	archived := filepath.Join(home, "contexts", "acme", "app", "archive", "old", "task-context", "t1", "plan.md")
	layouttest.WriteFile(t, archived, "# Archived plan\n")
	moved := filepath.Join(home, "contexts", "0a-uuid-project", "task-context", "t3", "plan.md")
	layouttest.WriteFile(t, moved, "# UUID project plan\n")

	layouttest.Apply(t, Step, home)

	plan := filepath.Join(home, "data", "tasks", "2026-06", "t1", "plan.md")
	if got := layouttest.ReadFile(t, plan); got != "# Plan\n" {
		t.Fatalf("t1 plan = %q, want the project context's, not the archived copy", got)
	}
	if layouttest.ReadFile(t, archived) != "# Archived plan\n" {
		t.Fatal("the archived copy moved")
	}
	if !layouts.Exists(filepath.Join(home, "data", "tasks", "2026-12", "t3", "plan.md")) {
		t.Fatal("the UUID project's task context did not move")
	}
}
