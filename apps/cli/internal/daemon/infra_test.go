package daemon

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/workspace"
	nodeworkspace "yishan/apps/cli/internal/workspace/service"
)

// TestApp_WatcherInvalidatesFileCache checks the infra wiring end to end: a
// file written on disk reaches the Files cache through the watcher without
// the frontend event hub.
func TestApp_WatcherInvalidatesFileCache(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if output, err := exec.Command("git", "init", root).CombinedOutput(); err != nil {
		t.Fatalf("git init: %v (%s)", err, output)
	}
	if err := os.WriteFile(filepath.Join(root, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := newWatchTestApp(t)
	if _, err := app.svc.Workspaces.Open(workspace.OpenRequest{ID: "ws-1", Path: root}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	app.svc.Workspaces.WatchActive()
	if !app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected the opened workspace to be watched")
	}
	entries, err := app.infra.Files.List(context.Background(), root, "", false)
	if err != nil || len(entries) != 1 {
		t.Fatalf("prime cache = %+v, %v", entries, err)
	}
	// Rewrite the file on every iteration: an event inside the watcher's
	// startup lag is ignored, so a later write retries until one is observed.
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if err := os.WriteFile(filepath.Join(root, "b.txt"), []byte("b"), 0o644); err != nil {
			t.Fatal(err)
		}
		entries, err = app.infra.Files.List(context.Background(), root, "", false)
		if err == nil && len(entries) == 2 {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("file cache was not invalidated by the watcher: %+v, %v", entries, err)
}

// newWatchTestApp builds the real infra and state layers plus a workspace
// service without persistence, for watcher and file-cache tests.
func newWatchTestApp(t *testing.T) *App {
	t.Helper()
	lc := &lifecycle{}
	in := newInfra(Config{}, lc)
	s := newState(newStores(openTestDB(t)), in, lc)
	workspaces := nodeworkspace.New(nodeworkspace.Deps{
		Registry:    s.Registry,
		Files:       in.Files,
		Git:         in.Git,
		Terminals:   in.Terminals,
		Events:      in.Events,
		Watchers:    in.Watcher,
		PRTracker:   s.PRTracker,
		NodeID:      "node-1",
		LogFilePath: filepath.Join(t.TempDir(), "daemon.log"),
	})
	lc.OnStop(workspaces.StopBackground)
	app := &App{lc: lc, infra: in, state: s, svc: &services{Workspaces: workspaces}}
	t.Cleanup(func() { _ = app.Close() })
	return app
}
