package layout1

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

// writeMemoryHome writes a 0.27 home with a clone whose MEMORY.md has two
// facts, and a PERSONA.md with one, and returns the home and the clone.
func writeMemoryHome(t *testing.T) (string, string) {
	t.Helper()
	userHome := layouttest.UserHome(t)
	home := filepath.Join(userHome, ".yishan")
	clone := filepath.Join(userHome, "code", "app")
	layouttest.WriteFile(t, filepath.Join(clone, ".my-context", "MEMORY.md"), "# Project Memory\n\n"+
		"## Decisions\n\n- 2026-11-02 — Squash merge on main. Why: linear history.\n\n"+
		"## Durable Discoveries\n\n- [Invariant] 2026-11-03 — The daemon owns memory.\n")
	layouttest.WriteFile(t, filepath.Join(clone, ".my-context", "MEMORY.md.lock"), "")
	layouttest.WriteLegacyHome(t, home, clone)
	layouttest.WriteFile(t, filepath.Join(home, "memory", "PERSONA.md"),
		"# Developer Persona\n\n## Communication Style\n\n- Replies in Chinese\n")
	return home, clone
}

func TestStepWritesTheEntriesWhere028KeptThem(t *testing.T) {
	home, clone := writeMemoryHome(t)

	if report := layouttest.Apply(t, Step, home); len(report.FailLines) != 0 {
		t.Fatalf("report = %+v", report)
	}

	projectDir := filepath.Join(clone, ".my-context", "memory")
	decision, err := entry.Load(projectDir, "squash-merge-on-main")
	if err != nil || decision.Type != entry.TypeDecision || decision.Created != "2026-11-02" ||
		decision.Source != "migration: MEMORY.md (Decisions)" || decision.Status != entry.StatusActive {
		t.Fatalf("decision = %+v, %v", decision, err)
	}
	if _, err := entry.Load(projectDir, "invariant-the-daemon-owns-memory"); err != nil {
		t.Fatalf("the discovery: %v", err)
	}
	userDir := filepath.Join(home, "data", "memory", "user")
	if user, errs := entry.LoadAll(userDir); len(errs) != 0 || len(user) != 1 ||
		user[0].Type != entry.TypePreference {
		t.Fatalf("user entries = %+v, %v", user, errs)
	}
	for _, path := range []string{
		filepath.Join(clone, ".my-context", "MEMORY.md.migrated"), filepath.Join(userDir, "PERSONA.md.migrated"),
	} {
		if !layouts.Exists(path) {
			t.Errorf("%s is missing", path)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(clone, ".my-context", "MEMORY.md"))
	layouttest.AssertMissing(t, filepath.Join(clone, ".my-context", "MEMORY.md.lock"))
	layouttest.AssertMissing(t, filepath.Join(home, "memory"))

	Step.Retry(t.Context(), home, &layouttest.Backup{}, &layouttest.Report{})
	if entries, _ := os.ReadDir(projectDir); len(entries) != 2 {
		t.Fatalf("a second conversion left %d files", len(entries))
	}
}

func TestStepLeavesAMemoryFileItCannotConvert(t *testing.T) {
	home, clone := writeMemoryHome(t)
	// A file where the entry directory belongs makes every write fail.
	layouttest.WriteFile(t, filepath.Join(clone, ".my-context", "memory"), "not a directory")

	report := layouttest.Apply(t, Step, home)

	if len(report.FailLines) != 1 || !strings.Contains(report.FailLines[0], "MEMORY.md") {
		t.Fatalf("report = %+v", report)
	}
	if !strings.Contains(layouttest.ReadFile(t, filepath.Join(clone, ".my-context", "MEMORY.md")), "Squash") {
		t.Fatal("the MEMORY.md that failed changed")
	}
	layouttest.AssertMissing(t, filepath.Join(clone, ".my-context", "MEMORY.md.migrated"))
}

func TestStepWritesEveryFactOfOneTitle(t *testing.T) {
	dir := t.TempDir()
	facts := []fact{{Type: typeDecision, Title: "Same"}, {Type: typeDecision, Title: "Same"}}
	facts[0].Body, facts[1].Body = "First.", "Second."

	written, err := writeEntries(dir, facts, "MEMORY.md", layouttest.Time)

	if err != nil || len(written) != 2 || filepath.Base(written[1]) != "same-2.md" {
		t.Fatalf("written = %q, %v", written, err)
	}
	if second, err := entry.Load(dir, "same-2"); err != nil || second.Created != "2026-12-05" {
		t.Fatalf("undated entry = %+v, %v; want it dated today", second, err)
	}
}
