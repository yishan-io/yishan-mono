package memory

import (
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/cmd/cmdtest"
	"yishan/apps/cli/cmd/cmdutil"
	memoryfile "yishan/apps/cli/internal/memory/file"
)

func TestMemoryReadCommand(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	projectRoot := newMemoryCommandProject(t)
	content := "# Notes\n\nNotes live with the task.\n"
	memoryRoot, err := memoryfile.ResolveProjectMemoryRoot(projectRoot)
	if err != nil {
		t.Fatalf("ResolveProjectMemoryRoot: %v", err)
	}
	if err := os.WriteFile(filepath.Join(memoryRoot, "notes.md"), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}

	readCommand := cmdtest.NewCommand("read", runMemoryRead, registerMemoryReadFlags)
	readCommand.Flags().Set("project-root", projectRoot)
	printed := cmdtest.CaptureStdout(t, func() {
		if err := runMemoryRead(readCommand, []string{"notes.md"}); err != nil {
			t.Fatalf("runMemoryRead: %v", err)
		}
	})
	if printed != content {
		t.Fatalf("read printed %q, want %q", printed, content)
	}
}

func TestMemoryCommands_ClassifyFailures(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	projectRoot := newMemoryCommandProject(t)

	missingRead := cmdtest.NewCommand("read", runMemoryRead, registerMemoryReadFlags)
	missingRead.Flags().Set("project-root", projectRoot)
	err := runMemoryRead(missingRead, []string{"absence.md"})
	if code := cmdutil.ClassifyError(err); code != "not_found" {
		t.Fatalf("missing read code = %q (%v)", code, err)
	}

	escapeRead := cmdtest.NewCommand("read", runMemoryRead, registerMemoryReadFlags)
	escapeRead.Flags().Set("project-root", projectRoot)
	err = runMemoryRead(escapeRead, []string{"../escape.md"})
	if code := cmdutil.ClassifyError(err); code != "permission_denied" {
		t.Fatalf("escape read code = %q (%v)", code, err)
	}
}

func newMemoryCommandProject(t *testing.T) string {
	t.Helper()
	projectRoot := t.TempDir()
	if err := os.MkdirAll(filepath.Join(projectRoot, ".my-context"), 0o755); err != nil {
		t.Fatal(err)
	}
	return projectRoot
}
