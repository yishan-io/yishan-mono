package service

import (
	"testing"
)

func TestWatchAndTrack_WatchesANonGitWorkspace(t *testing.T) {
	s := newTestService(t, nil, "node-1")
	path := t.TempDir()
	openFolderWorkspace(t, s, "notes-primary", path)
	ws, err := s.GetWorkspace("notes-primary")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}

	if err := s.WatchAndTrack(ws); err != nil {
		t.Fatalf("watch: %v", err)
	}
	if !s.deps.Watchers.IsWatching(ws.Path) {
		t.Fatalf("expected the file watcher on %s", ws.Path)
	}
}
