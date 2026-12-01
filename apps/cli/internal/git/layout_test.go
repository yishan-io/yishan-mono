package git

import (
	"os"
	"path/filepath"
	"slices"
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

// newLinkedLayout creates a main repository and a linked worktree on branch
// feature, and returns the worktree layout.
func newLinkedLayout(t *testing.T) Layout {
	t.Helper()
	root := evalSymlinks(t, t.TempDir())
	main := filepath.Join(root, "main")
	runGit(t, root, "init", main)
	runGit(t, main, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-m", "init")
	runGit(t, main, "worktree", "add", "-b", "feature", filepath.Join(root, "feature"))
	layout, ok := ResolveLayout(filepath.Join(root, "feature"))
	if !ok {
		t.Fatal("linked worktree layout did not resolve")
	}
	return layout
}

func TestLayoutClassify_MainWorkingTree(t *testing.T) {
	root := "/repo"
	layout := Layout{Root: root, GitDir: "/repo/.git", CommonDir: "/repo/.git"}
	for path, want := range map[string]PathKind{
		"/repo/.git":                     PathMetadata,
		"/repo/.git/index":               PathMetadata,
		"/repo/.git/HEAD":                PathBranch,
		"/repo/.git/packed-refs":         PathBranch,
		"/repo/.git/refs/heads/a/b":      PathBranch,
		"/repo/.git/refs/tags/v1":        PathMetadata,
		"/repo/.github/workflows/ci.yml": PathOutside,
		"/repo/.gitignore":               PathOutside,
		"/repo/src/main.go":              PathOutside,
	} {
		if got := layout.Classify(path); got != want {
			t.Errorf("Classify(%q) = %v, want %v", path, got, want)
		}
	}
}

func TestLayoutClassify_LinkedWorktree(t *testing.T) {
	layout := newLinkedLayout(t)
	common := layout.CommonDir
	for path, want := range map[string]PathKind{
		filepath.Join(layout.Root, ".git"):                   PathMetadata,
		filepath.Join(layout.GitDir, "HEAD"):                 PathBranch,
		filepath.Join(layout.GitDir, "index"):                PathMetadata,
		filepath.Join(common, "refs", "heads", "feature"):    PathBranch,
		filepath.Join(common, "packed-refs"):                 PathBranch,
		filepath.Join(common, "info", "exclude"):             PathMetadata,
		filepath.Join(common, "HEAD"):                        PathForeign,
		filepath.Join(common, "index"):                       PathForeign,
		filepath.Join(common, "worktrees", "other", "index"): PathForeign,
		filepath.Join(layout.Root, "README.md"):              PathOutside,
	} {
		if got := layout.Classify(path); got != want {
			t.Errorf("Classify(%q) = %v, want %v", path, got, want)
		}
	}
}

func TestLayoutIsIgnoreConfig(t *testing.T) {
	layout := newLinkedLayout(t)
	for path, want := range map[string]bool{
		filepath.Join(layout.Root, ".gitignore"):           true,
		filepath.Join(layout.Root, "sub", ".gitignore"):    true,
		filepath.Join(layout.Root, ".git"):                 true,
		filepath.Join(layout.CommonDir, "info", "exclude"): true,
		filepath.Join(layout.Root, ".github", "ci.yml"):    false,
		filepath.Join(layout.GitDir, "index"):              false,
	} {
		if got := layout.IsIgnoreConfig(path); got != want {
			t.Errorf("IsIgnoreConfig(%q) = %v, want %v", path, got, want)
		}
	}
}

func TestLayoutMetadataDirs_LinkedWorktreeIncludesSharedRefs(t *testing.T) {
	layout := newLinkedLayout(t)
	if err := os.MkdirAll(filepath.Join(layout.CommonDir, "info"), 0o755); err != nil {
		t.Fatal(err)
	}
	dirs := layout.MetadataDirs()
	for _, want := range []string{
		layout.GitDir, layout.CommonDir,
		filepath.Join(layout.CommonDir, "refs", "heads"), filepath.Join(layout.CommonDir, "info"),
	} {
		if !slices.Contains(dirs, want) {
			t.Fatalf("MetadataDirs() = %v, missing %q", dirs, want)
		}
	}
}
