package watch

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
	"yishan/apps/cli/internal/git"
)

func removeWorktree(t *testing.T, worktreePath string) {
	t.Helper()
	if err := os.RemoveAll(worktreePath); err != nil {
		t.Fatal(err)
	}
}

func replaceWorktreeWithFile(t *testing.T, worktreePath string) {
	t.Helper()
	removeWorktree(t, worktreePath)
	if err := os.WriteFile(worktreePath, nil, 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestRootWatcher_HandleChangedPathSkipsMissingWorktree(t *testing.T) {
	worktreePath := t.TempDir()
	hub := newEventHub()
	watcher := &rootWatcher{
		id:      "workspace-1",
		path:    worktreePath,
		layout:  git.Layout{Root: worktreePath, GitDir: filepath.Join(worktreePath, ".git")},
		sink:    eventHubWatcherSink{events: hub},
		readyAt: time.Now().Add(-time.Minute),
	}

	removeWorktree(t, worktreePath)
	watcher.handleChangedPath(filepath.Join(worktreePath, ".git", "index"))

	expectNoEvent(t, hub.events, watcherDebounce+100*time.Millisecond)
}

func TestRootWatcher_HandleChangedPathSkipsNonDirectoryWorktree(t *testing.T) {
	worktreePath := t.TempDir()
	hub := newEventHub()
	watcher := &rootWatcher{
		id:      "workspace-1",
		path:    worktreePath,
		layout:  git.Layout{Root: worktreePath, GitDir: filepath.Join(worktreePath, ".git")},
		sink:    eventHubWatcherSink{events: hub},
		readyAt: time.Now().Add(-time.Minute),
	}

	replaceWorktreeWithFile(t, worktreePath)
	watcher.handleChangedPath(filepath.Join(worktreePath, ".git", "index"))

	expectNoEvent(t, hub.events, watcherDebounce+100*time.Millisecond)
}

// newClassifyEntry builds a ready rootWatcher for root whose events go to hub.
func newClassifyEntry(t *testing.T, root string, hub *eventHub) *rootWatcher {
	t.Helper()
	w := New(Config{LinkName: testLinkName}).buildRootWatcher("workspace-1", root)
	w.sink = eventHubWatcherSink{events: hub}
	w.readyAt = time.Now().Add(-time.Minute)
	t.Cleanup(w.close)
	return w
}

// newLinkedWorktree creates a main repository with one commit and a linked
// worktree on branch feature. It returns the worktree root and the common dir.
func newLinkedWorktree(t *testing.T) (string, string) {
	t.Helper()
	base := evalSymlinks(t, t.TempDir())
	main := filepath.Join(base, "main")
	runGitCommand(t, base, "init", main)
	runGitCommand(t, main, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-m", "init")
	worktree := filepath.Join(base, "feature")
	runGitCommand(t, main, "worktree", "add", "-b", "feature", worktree)
	return worktree, filepath.Join(main, ".git")
}

func runGitCommand(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v (%s)", args, err, output)
	}
}

func expectGitChanged(t *testing.T, events <-chan frontendEvent, wantAffectsBranch bool) {
	t.Helper()
	event := expectEventTopic(t, events, "git.changed")
	payload, _ := event.Payload.(map[string]any)
	if payload["affectsBranch"] != wantAffectsBranch {
		t.Fatalf("git.changed payload = %#v, want affectsBranch %v", payload, wantAffectsBranch)
	}
}

func TestRootWatcher_DotPrefixedWorkingTreePathsAreFiles(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	initGitRepo(t, root)
	hub := newEventHub()
	w := newClassifyEntry(t, root, hub)

	w.handleChangedPath(filepath.Join(root, ".github", "workflows", "ci.yml"))

	event := expectEventTopic(t, hub.events, "workspace.files.changed")
	expectChangedPath(t, event, ".github/workflows/ci.yml")
}

func TestRootWatcher_LinkedWorktreeBranchRefChangesBranch(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	for _, changed := range []string{
		filepath.Join(commonDir, "refs", "heads", "feature"),
		filepath.Join(commonDir, "packed-refs"),
	} {
		hub := newEventHub()
		w := newClassifyEntry(t, worktree, hub)
		w.handleChangedPath(changed)
		expectGitChanged(t, hub.events, true)
	}
}

func TestRootWatcher_LinkedWorktreeIgnoresOtherWorktreeMetadata(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	hub := newEventHub()
	w := newClassifyEntry(t, worktree, hub)

	w.handleChangedPath(filepath.Join(commonDir, "index"))
	w.handleChangedPath(filepath.Join(commonDir, "HEAD"))

	expectNoEvent(t, hub.events, watcherDebounce+200*time.Millisecond)
}

func TestRootWatcher_LinkedWorktreeExcludeClearsIgnoreCache(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	w := newClassifyEntry(t, worktree, newEventHub())
	generation := w.ignoreGeneration

	w.clearIgnoreCacheIfNeeded(filepath.Join(commonDir, "info", "exclude"))

	if w.ignoreGeneration == generation {
		t.Fatal("a change to the shared info/exclude did not clear the ignore cache")
	}
}
