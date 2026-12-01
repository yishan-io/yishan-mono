package git

import (
	"os"
	"path/filepath"
	"testing"
)

func TestResolveLayout_MainWorkingTree(t *testing.T) {
	root := t.TempDir()
	gitDir := filepath.Join(root, ".git")
	if err := os.MkdirAll(gitDir, 0o755); err != nil {
		t.Fatal(err)
	}
	layout, ok := ResolveLayout(root)
	if !ok || layout.GitDir != gitDir || layout.CommonDir != gitDir {
		t.Fatalf("layout = %+v, %v", layout, ok)
	}
	if layout.ExcludeFile() != filepath.Join(gitDir, "info", "exclude") {
		t.Fatalf("exclude file = %q", layout.ExcludeFile())
	}
}

func TestResolveLayout_LinkedWorktree(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	main := filepath.Join(root, "main")
	runGit(t, root, "init", main)
	runGit(t, main, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-m", "init")
	worktree := filepath.Join(root, "feature")
	runGit(t, main, "worktree", "add", "-b", "feature", worktree)

	layout, ok := ResolveLayout(worktree)
	commonDir := filepath.Join(main, ".git")
	if !ok || layout.GitDir != filepath.Join(commonDir, "worktrees", "feature") || layout.CommonDir != commonDir {
		t.Fatalf("layout = %+v, %v", layout, ok)
	}
	if layout.ExcludeFile() != filepath.Join(commonDir, "info", "exclude") {
		t.Fatalf("exclude file = %q", layout.ExcludeFile())
	}
}

func TestResolveLayout_RelativeGitDirFile(t *testing.T) {
	root := t.TempDir()
	gitDir := filepath.Join(root, "main-repo", ".git", "worktrees", "my-worktree")
	if err := os.MkdirAll(gitDir, 0o755); err != nil {
		t.Fatal(err)
	}
	worktree := filepath.Join(root, "main-repo", "worktrees", "my-worktree")
	if err := os.MkdirAll(worktree, 0o755); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(worktree, ".git"), "gitdir: ../../.git/worktrees/my-worktree\n")
	writeFile(t, filepath.Join(gitDir, "commondir"), "../..\n")

	layout, ok := ResolveLayout(worktree)
	if !ok || layout.GitDir != gitDir || layout.CommonDir != filepath.Join(root, "main-repo", ".git") {
		t.Fatalf("layout = %+v, %v", layout, ok)
	}
}

func TestResolveLayout_FallsBackWithoutGitMetadata(t *testing.T) {
	for _, test := range []struct {
		name  string
		setup func(t *testing.T, root string)
	}{
		{name: "no .git entry", setup: func(*testing.T, string) {}},
		{name: "invalid .git file", setup: func(t *testing.T, root string) {
			writeFile(t, filepath.Join(root, ".git"), "some-random-content\n")
		}},
		{name: "missing gitdir target", setup: func(t *testing.T, root string) {
			writeFile(t, filepath.Join(root, ".git"), "gitdir: /does/not/exist\n")
		}},
	} {
		t.Run(test.name, func(t *testing.T) {
			root := t.TempDir()
			test.setup(t, root)
			layout, ok := ResolveLayout(root)
			entry := filepath.Join(root, ".git")
			if ok || layout.GitDir != entry || layout.CommonDir != entry {
				t.Fatalf("layout = %+v, %v; want fallback to %q", layout, ok, entry)
			}
		})
	}
}

func writeFile(t *testing.T, path string, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func evalSymlinks(t *testing.T, path string) string {
	t.Helper()
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return resolved
}
