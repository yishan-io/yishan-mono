package watch

import (
	"path/filepath"
	"testing"
	"time"
	"yishan/apps/cli/internal/git"
)

func TestRootWatcher_HandleChangedPathSkipsMissingWorktree(t *testing.T) {
	worktreePath := t.TempDir()
	bus := newEventBus()
	watcher := &rootWatcher{
		id:      "workspace-1",
		path:    worktreePath,
		layout:  git.Layout{Root: worktreePath, GitDir: filepath.Join(worktreePath, ".git")},
		sink:    eventBusWatcherSink{events: bus},
		readyAt: time.Now().Add(-time.Minute),
	}

	removeWorktree(t, worktreePath)
	watcher.handleChangedPath(filepath.Join(worktreePath, ".git", "index"))

	expectNoEvent(t, bus.events, watcherDebounce+100*time.Millisecond)
}

func TestRootWatcher_HandleChangedPathSkipsNonDirectoryWorktree(t *testing.T) {
	worktreePath := t.TempDir()
	bus := newEventBus()
	watcher := &rootWatcher{
		id:      "workspace-1",
		path:    worktreePath,
		layout:  git.Layout{Root: worktreePath, GitDir: filepath.Join(worktreePath, ".git")},
		sink:    eventBusWatcherSink{events: bus},
		readyAt: time.Now().Add(-time.Minute),
	}

	replaceWorktreeWithFile(t, worktreePath)
	watcher.handleChangedPath(filepath.Join(worktreePath, ".git", "index"))

	expectNoEvent(t, bus.events, watcherDebounce+100*time.Millisecond)
}

func TestRootWatcher_DotPrefixedWorkingTreePathsAreFiles(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	initGitRepo(t, root)
	bus := newEventBus()
	w := newClassifyEntry(t, root, bus)

	w.handleChangedPath(filepath.Join(root, ".github", "workflows", "ci.yml"))

	event := expectEventTopic(t, bus.events, "workspace.files.changed")
	expectChangedPath(t, event, ".github/workflows/ci.yml")
}

func TestRootWatcher_LinkedWorktreeBranchRefChangesBranch(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	for _, changed := range []string{
		filepath.Join(commonDir, "refs", "heads", "feature"),
		filepath.Join(commonDir, "packed-refs"),
	} {
		bus := newEventBus()
		w := newClassifyEntry(t, worktree, bus)
		w.handleChangedPath(changed)
		expectGitChanged(t, bus.events, true)
	}
}

func TestRootWatcher_LinkedWorktreeIgnoresOtherWorktreeMetadata(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	bus := newEventBus()
	w := newClassifyEntry(t, worktree, bus)

	w.handleChangedPath(filepath.Join(commonDir, "index"))
	w.handleChangedPath(filepath.Join(commonDir, "HEAD"))

	expectNoEvent(t, bus.events, watcherDebounce+200*time.Millisecond)
}

func TestRootWatcher_LinkedWorktreeExcludeClearsIgnoreCache(t *testing.T) {
	worktree, commonDir := newLinkedWorktree(t)
	w := newClassifyEntry(t, worktree, newEventBus())
	generation := w.ignoreGeneration

	w.clearIgnoreCacheIfNeeded(filepath.Join(commonDir, "info", "exclude"))

	if w.ignoreGeneration == generation {
		t.Fatal("a change to the shared info/exclude did not clear the ignore cache")
	}
}
