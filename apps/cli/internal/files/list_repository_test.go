package files

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestFS_ResolveCachedRepositoryMemoizesWalkUp(t *testing.T) {
	svc := NewFS(nil)
	calls := 0
	svc.gitMarkerStat = func(string) (bool, error) {
		calls++
		return false, nil
	}
	root := t.TempDir()
	cache := map[string]string{}
	directories := []string{
		filepath.Join(root, "a", "b", "c"),
		filepath.Join(root, "a", "b", "d"),
		filepath.Join(root, "a", "e"),
	}
	for _, directory := range directories {
		repo, err := svc.resolveCachedRepository(context.Background(), root, directory, cache)
		if err != nil {
			t.Fatal(err)
		}
		if repo != root {
			t.Fatalf("repo=%q, want root %q", repo, root)
		}
	}
	// Naive walk-up would stat 4+4+3 = 11 directories (c,b,a,root / d,b,a,root /
	// e,a,root). Path compression stats each unique directory exactly once: 6.
	if calls != 6 {
		t.Fatalf("repository discovery stat'd %d directories, want 6", calls)
	}
}

func TestFS_ResolveCachedRepositoryFindsNestedMarker(t *testing.T) {
	svc := NewFS(nil)
	root := t.TempDir()
	repoDir := filepath.Join(root, "a", "b")
	svc.gitMarkerStat = func(dir string) (bool, error) {
		return dir == repoDir, nil
	}
	cache := map[string]string{}
	cases := []struct {
		directory string
		want      string
	}{
		{filepath.Join(repoDir, "c"), repoDir},
		{filepath.Join(repoDir, "d"), repoDir},
		{filepath.Join(root, "e"), root},
	}
	for _, scenario := range cases {
		repo, err := svc.resolveCachedRepository(context.Background(), root, scenario.directory, cache)
		if err != nil {
			t.Fatal(err)
		}
		if repo != scenario.want {
			t.Fatalf("dir=%s repo=%q, want %q", scenario.directory, repo, scenario.want)
		}
	}
}

func TestFS_ResolveCachedRepositoryPropagatesError(t *testing.T) {
	svc := NewFS(nil)
	sentinel := errors.New("stat failed")
	svc.gitMarkerStat = func(string) (bool, error) { return false, sentinel }
	_, err := svc.resolveCachedRepository(
		context.Background(),
		t.TempDir(),
		filepath.Join(t.TempDir(), "a"),
		map[string]string{},
	)
	if !errors.Is(err, sentinel) {
		t.Fatalf("err=%v, want sentinel", err)
	}
}

func TestFS_List_ContextPartition(t *testing.T) {
	for _, ordinary := range []bool{false, true} {
		for _, fail := range []bool{false, true} {
			t.Run(fmtBoundaryCase(ordinary, fail), func(t *testing.T) {
				svc := NewFS(nil)
				calls := 0
				svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
					calls++
					script := "input=$(tr '\\000' '\\n'); case \"$input\" in *.my-context*) exit 128;; esac; exit 1"
					if fail {
						script = "exit 128"
					}
					return exec.CommandContext(ctx, "/bin/sh", "-c", script), true
				}
				entries := []Entry{{Path: ".my-context/notes.md"}}
				path := ".my-context"
				if ordinary {
					entries = append(entries, Entry{Path: "visible.txt", IsIgnored: true})
					path = ""
				}
				got, err := svc.markIgnoredEntries(context.Background(), t.TempDir(), path, entries, false)
				if (err != nil) != (ordinary && fail) {
					t.Fatalf("entries=%v err=%v", got, err)
				}
				if err == nil && !got[0].IsIgnored {
					t.Fatal("context entry not ignored")
				}
				if !ordinary && calls != 0 {
					t.Fatalf("context-only input started %d commands", calls)
				}
			})
		}
	}
}

func fmtBoundaryCase(ordinary, fail bool) string {
	if ordinary {
		if fail {
			return "mixed-failure"
		}
		return "mixed"
	}
	if fail {
		return "context-only-unavailable"
	}
	return "context-only"
}

func TestFS_List_QuietFailureAfterBulkSuccess(t *testing.T) {
	svc := NewFS(nil)
	svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		script := "exit 0"
		if strings.Contains(strings.Join(args, " "), "--quiet") {
			script = "exit 128"
		}
		return exec.CommandContext(ctx, "/bin/sh", "-c", script), true
	}
	entries, err := svc.markIgnoredEntries(
		context.Background(),
		t.TempDir(),
		"child",
		[]Entry{{Path: "child/file"}},
		false,
	)
	if err == nil || entries != nil {
		t.Fatalf("entries=%v err=%v", entries, err)
	}
}

func runBoundaryGit(t *testing.T, root string, args ...string) {
	t.Helper()
	command := append([]string{"-C", root}, args...)
	if output, err := exec.Command("git", command...).CombinedOutput(); err != nil {
		t.Fatalf("git %v: %s: %v", args, output, err)
	}
}

func createSubmoduleFixture(t *testing.T) string {
	t.Helper()
	source, root := t.TempDir(), t.TempDir()
	initGitRepo(t, source)
	for name, contents := range map[string]string{"tracked.txt": "tracked", ".gitignore": "*.log\n"} {
		if err := os.WriteFile(filepath.Join(source, name), []byte(contents), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	runBoundaryGit(t, source, "add", ".")
	runBoundaryGit(t, source, "-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "fixture")
	initGitRepo(t, root)
	runBoundaryGit(t, root, "-c", "protocol.file.allow=always", "submodule", "add", source, "sub")
	if err := os.Mkdir(filepath.Join(root, "sub", "nested"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"sub/ignored.log", "sub/nested/file.txt"} {
		if err := os.WriteFile(filepath.Join(root, path), []byte("hello"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func TestFS_List_SubmoduleBrowsing(t *testing.T) {
	root := createSubmoduleFixture(t)
	for _, recursive := range []bool{false, true} {
		for _, path := range []string{"sub", "sub/nested"} {
			entries, err := NewFS(nil).List(context.Background(), root, path, recursive)
			if err != nil {
				t.Fatalf("path=%s recursive=%t: %v", path, recursive, err)
			}
			byPath := map[string]Entry{}
			for _, entry := range entries {
				byPath[entry.Path] = entry
				if entry.Name == ".git" {
					t.Fatal("exposed Git metadata")
				}
			}
			expected := "sub/nested/file.txt"
			if path == "sub" && !recursive {
				expected = "sub/tracked.txt"
			}
			if entry, ok := byPath[expected]; !ok || entry.Size == 0 || entry.Mode == 0 || entry.ModifiedAt == "" {
				t.Fatalf("missing metadata for %s: %v", expected, entries)
			}
			if path == "sub" && !byPath["sub/ignored.log"].IsIgnored {
				t.Fatalf("submodule ignore rules lost: %v", entries)
			}
		}
	}
}

func TestFS_List_SubmoduleOperationalFailure(t *testing.T) {
	root := createSubmoduleFixture(t)
	if err := os.WriteFile(filepath.Join(root, "sub", ".git"), []byte("gitdir: missing\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, recursive := range []bool{false, true} {
		entries, err := NewFS(nil).List(context.Background(), root, "sub", recursive)
		if err == nil || entries != nil {
			t.Fatalf("recursive=%t entries=%v err=%v", recursive, entries, err)
		}
	}
}
