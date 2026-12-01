package watch

import (
	"os"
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
