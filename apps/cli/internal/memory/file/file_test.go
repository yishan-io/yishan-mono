package file

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/platform/config"
)

func TestResolveProjectRoot_RejectsContextRootAndYishanStores(t *testing.T) {
	homeDirectory := t.TempDir()
	t.Setenv("HOME", homeDirectory)
	t.Setenv("YISHAN_HOME", "")
	projectRoot := newMemoryTestProject(t)
	contextRoot, err := ResolveProjectMemoryRoot(projectRoot)
	if err != nil {
		t.Fatalf("ResolveProjectMemoryRoot: %v", err)
	}
	contextCases := []string{contextRoot, filepath.Join(homeDirectory, ".yishan", "contexts", "repo")}
	for _, candidate := range contextCases {
		if _, err := ResolveProjectRoot(candidate, ""); !errors.Is(err, ErrUnsafePath) {
			t.Fatalf("ResolveProjectRoot(%q) error = %v", candidate, err)
		}
	}
	resolved, err := ResolveProjectRoot(projectRoot, "")
	if err != nil || resolved != projectRoot {
		t.Fatalf("ResolveProjectRoot = %q, %v", resolved, err)
	}
}

func TestResolveProjectRoot_FindsAncestorFromWorkingDirectory(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	nested := filepath.Join(projectRoot, "src", "deep")
	if err := os.MkdirAll(nested, 0o755); err != nil {
		t.Fatal(err)
	}
	resolved, err := ResolveProjectRoot("", nested)
	if err != nil || resolved != projectRoot {
		t.Fatalf("ResolveProjectRoot = %q, %v", resolved, err)
	}
}

func TestResolveProjectMemoryRoot_FollowsProjectContextSymlink(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := t.TempDir()
	canonicalRoot := filepath.Join(t.TempDir(), "canonical-context")
	if err := os.MkdirAll(canonicalRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(canonicalRoot, filepath.Join(projectRoot, config.ContextDirName())); err != nil {
		t.Fatal(err)
	}
	resolved, err := ResolveProjectMemoryRoot(projectRoot)
	if err != nil {
		t.Fatalf("ResolveProjectMemoryRoot: %v", err)
	}
	wantRoot, err := filepath.EvalSymlinks(canonicalRoot)
	if err != nil {
		t.Fatal(err)
	}
	if resolved != wantRoot {
		t.Fatalf("ResolveProjectMemoryRoot = %q, want %q", resolved, wantRoot)
	}
}

func TestRead_RejectsEscapeAndSymlinkedFile(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	memoryRoot := mustResolveMemoryRoot(t, projectRoot)
	for _, relativePath := range []string{"../outside.md", filepath.Join("..", "outside.md"), "/etc/passwd"} {
		if _, err := Read(memoryRoot, relativePath); !errors.Is(err, ErrUnsafePath) {
			t.Fatalf("Read(%q) error = %v", relativePath, err)
		}
	}
	target := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(target, []byte("secret"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(memoryRoot, "LINKED.md")); err != nil {
		t.Fatal(err)
	}
	if _, err := Read(memoryRoot, "LINKED.md"); !errors.Is(err, ErrUnsafePath) {
		t.Fatalf("Read symlink error = %v", err)
	}
}

func TestRead_ReportsMissingFile(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	if _, err := Read(
		mustResolveMemoryRoot(t, projectRoot),
		"MEMORY.md",
	); !errors.Is(
		err,
		ErrNotFound,
	) {
		t.Fatalf("Read error = %v", err)
	}
}

func isolateMemoryTestHome(t *testing.T) string {
	t.Helper()
	homeDirectory := t.TempDir()
	t.Setenv("HOME", homeDirectory)
	t.Setenv("YISHAN_HOME", "")
	t.Setenv("USERPROFILE", homeDirectory)
	return homeDirectory
}

func newMemoryTestProject(t *testing.T) string {
	t.Helper()
	projectRoot := t.TempDir()
	if err := os.MkdirAll(filepath.Join(projectRoot, config.ContextDirName()), 0o755); err != nil {
		t.Fatal(err)
	}
	return projectRoot
}

func mustResolveMemoryRoot(t *testing.T, projectRoot string) string {
	t.Helper()
	memoryRoot, err := ResolveProjectMemoryRoot(projectRoot)
	if err != nil {
		t.Fatalf("ResolveProjectMemoryRoot: %v", err)
	}
	return memoryRoot
}
