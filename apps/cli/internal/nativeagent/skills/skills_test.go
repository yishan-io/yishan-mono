package skills

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func installedSkills(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		if entry.IsDir() {
			names = append(names, entry.Name())
		}
	}
	return names
}

func TestInstallWritesTheSkillsOnceAndReplacesAnOldCopy(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "agent", "builtin-skills")
	if err := Install(dir); err != nil {
		t.Fatal(err)
	}
	want := []string{
		"brainstorm", "code-review", "context-task", "editing-whiteboards", "executing-plans", "finishing-task",
		"starting-task", "systematic-debugging", "test-driven-development", "writing-plans",
	}
	if got := installedSkills(t, dir); !slices.Equal(got, want) {
		t.Fatalf("skills = %v", got)
	}
	if _, err := os.Stat(filepath.Join(dir, "systematic-debugging", "root-cause-tracing.md")); err != nil {
		t.Fatalf("a skill's reference file is missing: %v", err)
	}

	// An unchanged install writes nothing: a file the user left stays.
	stray := filepath.Join(dir, "brainstorm", "stray.md")
	if err := os.WriteFile(stray, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := Install(dir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(stray); err != nil {
		t.Fatalf("an unchanged install rewrote the skills: %v", err)
	}

	// Another daemon version replaces the whole directory.
	if err := os.WriteFile(filepath.Join(dir, versionFile), []byte("older"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := Install(dir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(stray); !os.IsNotExist(err) {
		t.Fatalf("an old copy was kept: %v", err)
	}
	leftovers, _ := filepath.Glob(filepath.Join(filepath.Dir(dir), "builtin-skills.new-*"))
	if len(leftovers) != 0 {
		t.Fatalf("staging left behind: %v", leftovers)
	}
}
