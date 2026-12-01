package contextlink

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"yishan/apps/cli/internal/workspace"

	"yishan/apps/cli/internal/files"
	gitexec "yishan/apps/cli/internal/git/exec"
)

func splitLines(s string) []string {
	var lines []string
	lines = append(lines, gitexec.SplitNonEmptyLines(s)...)
	return lines
}

func TestFileServiceRecursiveListIncludesContextSymlinkContents(t *testing.T) {
	root := t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)

	contextDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(contextDir, "docs"), 0o755); err != nil {
		t.Fatalf("mkdir context docs: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, "docs", "brief.md"), []byte("brief"), 0o644); err != nil {
		t.Fatalf("write context brief: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, ".my-context")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("recursive list root: %v", err)
	}
	entryByPath := map[string]files.FileEntry{}
	for _, entry := range entries {
		entryByPath[entry.Path] = entry
	}
	for _, path := range []string{".my-context", ".my-context/docs", ".my-context/docs/brief.md"} {
		if _, ok := entryByPath[path]; !ok {
			t.Fatalf("expected %s in recursive list, got %+v", path, entries)
		}
	}
	if !entryByPath[".my-context"].IsDir || !entryByPath[".my-context/docs"].IsDir {
		t.Fatalf("expected context entries to be directories, got %+v", entryByPath)
	}
}

func TestFileServiceMarksIgnoredContextDescendants(t *testing.T) {
	root := t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)

	contextDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(contextDir, "docs"), 0o755); err != nil {
		t.Fatalf("mkdir context docs: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, "docs", "brief.md"), []byte("brief"), 0o644); err != nil {
		t.Fatalf("write context brief: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte(".my-context\n"), 0o644); err != nil {
		t.Fatalf("write gitignore: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, ".my-context")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("recursive list root: %v", err)
	}

	ignoredByPath := map[string]bool{}
	for _, entry := range entries {
		ignoredByPath[entry.Path] = entry.IsIgnored
	}
	for _, path := range []string{".my-context", ".my-context/docs", ".my-context/docs/brief.md"} {
		if !ignoredByPath[path] {
			t.Fatalf("expected %s to be marked ignored, got %+v", path, entries)
		}
	}

	childEntries, err := svc.List(context.Background(), root, ".my-context", false)
	if err != nil {
		t.Fatalf("list ignored context directory: %v", err)
	}
	if len(childEntries) != 1 || childEntries[0].Path != ".my-context/docs" {
		t.Fatalf("expected ignored context descendants, got %+v", childEntries)
	}
	for _, entry := range childEntries {
		if !entry.IsIgnored {
			t.Fatalf("expected ignored context child %s to be marked ignored, got %+v", entry.Path, entry)
		}
	}
}

func TestFileServiceMarksContextDescendantsIgnoredForChildOnlyPattern(t *testing.T) {
	root := t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)

	contextDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(contextDir, "docs"), 0o755); err != nil {
		t.Fatalf("mkdir context docs: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, "docs", "brief.md"), []byte("brief"), 0o644); err != nil {
		t.Fatalf("write context brief: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte(".my-context/*\n"), 0o644); err != nil {
		t.Fatalf("write gitignore: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, workspace.ContextLinkName)); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("recursive list: %v", err)
	}
	for _, entry := range entries {
		if entry.Path != workspace.ContextLinkName && !strings.HasPrefix(entry.Path, workspace.ContextLinkName+"/") {
			continue
		}
		if !entry.IsIgnored {
			t.Fatalf("expected child-only pattern to mark %s ignored, got %+v", entry.Path, entries)
		}
	}
}

func TestFileServiceRecursiveListHidesContextGitMetadata(t *testing.T) {
	root := t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)

	contextDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(contextDir, ".git"), 0o755); err != nil {
		t.Fatalf("mkdir context git metadata: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, ".git", "config"), []byte("[core]\n"), 0o644); err != nil {
		t.Fatalf("write context git config: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, "notes.md"), []byte("notes"), 0o644); err != nil {
		t.Fatalf("write context note: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, ".my-context")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("recursive list root: %v", err)
	}
	paths := map[string]bool{}
	for _, entry := range entries {
		paths[entry.Path] = true
	}
	if !paths[".my-context/notes.md"] {
		t.Fatalf("expected visible context note, got %+v", entries)
	}
	if paths[".my-context/.git"] || paths[".my-context/.git/config"] {
		t.Fatalf("expected context .git metadata to stay hidden, got %+v", entries)
	}
}

func TestFileServiceRecursiveListHidesContextGitFile(t *testing.T) {
	root := t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)

	contextDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(contextDir, ".git"), []byte("gitdir: ../actual.git\n"), 0o644); err != nil {
		t.Fatalf("write context git file: %v", err)
	}
	if err := os.WriteFile(filepath.Join(contextDir, "notes.md"), []byte("notes"), 0o644); err != nil {
		t.Fatalf("write context note: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, ".my-context")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("recursive list root: %v", err)
	}
	paths := map[string]bool{}
	for _, entry := range entries {
		paths[entry.Path] = true
	}
	if !paths[".my-context/notes.md"] {
		t.Fatalf("expected visible context note, got %+v", entries)
	}
	if paths[".my-context/.git"] {
		t.Fatalf("expected context .git file to stay hidden, got %+v", entries)
	}
}

func TestFileServiceList_ContextMetadataIsNotWorkspaceRepository(t *testing.T) {
	root, target := t.TempDir(), t.TempDir()
	initContextListingRepo(t, root)
	if err := os.Symlink(target, filepath.Join(root, workspace.ContextLinkName)); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{".git": "gitdir: missing\n", "notes.md": "notes"} {
		if err := os.WriteFile(filepath.Join(target, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	entries, err := files.NewFileServiceWithListingHook(MergeContextLinkEntries).
		List(context.Background(), root, workspace.ContextLinkName, true)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Name == ".git" || !entry.IsIgnored {
			t.Fatalf("unexpected context entry: %v", entry)
		}
	}
	if len(entries) != 2 {
		t.Fatalf("entries=%v", entries)
	}
}

type cancelOnInfoEntry struct {
	os.DirEntry
	stop func()
}

func (entry cancelOnInfoEntry) Info() (os.FileInfo, error) {
	entry.stop()
	return entry.DirEntry.Info()
}

func TestContextLinkTraversal_CancellationDuringMetadata(t *testing.T) {
	for _, isDeadline := range []bool{false, true} {
		t.Run(map[bool]string{false: "cancel", true: "deadline"}[isDeadline], func(t *testing.T) {
			root := t.TempDir()
			if err := os.WriteFile(filepath.Join(root, "notes.md"), []byte("x"), 0o644); err != nil {
				t.Fatal(err)
			}
			children, err := os.ReadDir(root)
			if err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			stop := cancel
			want := context.Canceled
			if isDeadline {
				var deadlineCancel context.CancelFunc
				ctx, deadlineCancel = context.WithTimeout(context.Background(), 20*time.Millisecond)
				defer deadlineCancel()
				stop = func() { <-ctx.Done() }
				want = context.DeadlineExceeded
			}
			entries := []files.FileEntry{}
			err = appendContextEntry(
				ctx,
				root,
				"",
				filepath.Join(root, "notes.md"),
				cancelOnInfoEntry{children[0], stop},
				nil,
				&entries,
			)
			if !errors.Is(err, want) {
				t.Fatalf("err=%v want=%v", err, want)
			}
		})
	}
}

func TestFileServiceSearch_IncludesContextFiles(t *testing.T) {
	root, contextDir := t.TempDir(), t.TempDir()
	initContextListingRepo(t, root)
	svc := files.NewFileServiceWithListingHook(MergeContextLinkEntries)
	if err := os.WriteFile(filepath.Join(contextDir, "MEMORY.md"), []byte("memory"), 0o644); err != nil {
		t.Fatalf("write context file: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte(".my-context\n"), 0o644); err != nil {
		t.Fatalf("write gitignore: %v", err)
	}
	if err := os.Symlink(contextDir, filepath.Join(root, workspace.ContextLinkName)); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, "main.go"), nil, 0o644); err != nil {
		t.Fatal(err)
	}

	results, err := svc.Search(root, "memory", 10, false)
	if err != nil || len(results) != 1 || results[0].Path != ".my-context/MEMORY.md" {
		t.Fatalf("search returned %+v, %v; want .my-context/MEMORY.md", results, err)
	}
}

func initContextListingRepo(t *testing.T, root string) {
	t.Helper()
	cmd := exec.Command("git", "-C", root, "init")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git init: %v (%s)", err, out)
	}
}
