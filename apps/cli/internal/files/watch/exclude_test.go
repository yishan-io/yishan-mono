package watch

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRootWatcher_ExcludesCommonLargeDirectories(t *testing.T) {
	skipDarwinWatcherIntegrationTest(t)

	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "node_modules"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "dist"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "build"), 0o755); err != nil {
		t.Fatal(err)
	}

	bus := newEventBus()
	watchers := newManagerForEventBus(bus, nil)
	defer watchers.Close()

	subID, events := bus.Subscribe()
	defer bus.Unsubscribe(subID)

	watchers.Watch("ws-test", root)
	drainEvents(events, 300*time.Millisecond)

	if err := os.WriteFile(filepath.Join(root, "node_modules", "pkg.json"), []byte("{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "dist", "out.js"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "build", "out.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectNoEvent(t, events, 500*time.Millisecond)
}

func TestRootWatcher_ExcludesGitIgnoredDirectories(t *testing.T) {
	skipDarwinWatcherIntegrationTest(t)

	root := evalSymlinks(t, t.TempDir())
	initGitRepo(t, root)
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte(".cache/\nignored/\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, ".cache"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "ignored", "nested"), 0o755); err != nil {
		t.Fatal(err)
	}

	bus := newEventBus()
	watchers := newManagerForEventBus(bus, nil)
	defer watchers.Close()

	subID, events := bus.Subscribe()
	defer bus.Unsubscribe(subID)

	watchers.Watch("ws-test", root)
	drainEvents(events, 300*time.Millisecond)

	if err := os.WriteFile(filepath.Join(root, ".cache", "tmp.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "ignored", "nested", "tmp.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectNoEvent(t, events, 500*time.Millisecond)
}

func TestRootWatcher_AlwaysWatchesMyContextEvenIfIgnored(t *testing.T) {
	skipDarwinWatcherIntegrationTest(t)

	root := evalSymlinks(t, t.TempDir())
	initGitRepo(t, root)
	if err := os.WriteFile(filepath.Join(root, ".gitignore"), []byte(".my-context/\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, ".my-context"), 0o755); err != nil {
		t.Fatal(err)
	}

	bus := newEventBus()
	watchers := newManagerForEventBus(bus, nil)
	defer watchers.Close()

	subID, events := bus.Subscribe()
	defer bus.Unsubscribe(subID)

	watchers.Watch("ws-test", root)
	drainEvents(events, 300*time.Millisecond)

	contextFile := filepath.Join(root, ".my-context", "notes.md")
	stopWrites := make(chan struct{})
	go writeUntilEvent(contextFile, "hello", 250*time.Millisecond, stopWrites)

	event := expectEventTopic(t, events, "workspace.files.changed")
	close(stopWrites)
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatal("expected map payload")
	}
	paths, ok := payload["changedRelativePaths"].([]string)
	if !ok {
		t.Fatal("expected []string changedRelativePaths")
	}
	if !containsPathWithSuffix(paths, ".my-context/notes.md") && !containsPath(paths, ".my-context") {
		t.Fatalf("expected .my-context or .my-context/notes.md in changed paths, got %v", paths)
	}
}

func TestWorkspaceWatchers_ReusesSharedContextWatchers(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	contextDir := filepath.Join(root, "shared-context")
	if err := os.MkdirAll(contextDir, 0o755); err != nil {
		t.Fatal(err)
	}

	workspaceOne := filepath.Join(root, "workspace-one")
	workspaceTwo := filepath.Join(root, "workspace-two")
	for _, workspacePath := range []string{workspaceOne, workspaceTwo} {
		if err := os.MkdirAll(filepath.Join(workspacePath, ".git"), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(contextDir, filepath.Join(workspacePath, ".my-context")); err != nil {
			t.Fatal(err)
		}
	}

	bus := newEventBus()
	watchers := newManagerForEventBus(bus, nil)
	defer watchers.Close()

	watchers.Watch(workspaceOne, workspaceOne)
	watchers.Watch(workspaceTwo, workspaceTwo)

	registration, ok := watchers.linkTargets[contextDir]
	if !ok {
		t.Fatal("expected shared context watcher registration")
	}
	if len(watchers.linkTargets) != 1 {
		t.Fatalf("expected 1 shared context watcher, got %d", len(watchers.linkTargets))
	}
	if len(registration.roots) != 2 {
		t.Fatalf("expected 2 workspace subscribers, got %d", len(registration.roots))
	}

	watchers.Unwatch(workspaceOne)
	registration, ok = watchers.linkTargets[contextDir]
	if !ok {
		t.Fatal("expected shared context watcher to remain after removing one workspace")
	}
	if len(registration.roots) != 1 {
		t.Fatalf("expected 1 remaining workspace subscriber, got %d", len(registration.roots))
	}

	watchers.Unwatch(workspaceTwo)
	if len(watchers.linkTargets) != 0 {
		t.Fatalf("expected shared context watchers to be cleaned up, got %d", len(watchers.linkTargets))
	}
}

func TestRootWatcher_WatchesAPlainDirectory(t *testing.T) {
	skipDarwinWatcherIntegrationTest(t)

	root := evalSymlinks(t, t.TempDir())
	bus := newEventBus()
	watchers := newManagerForEventBus(bus, nil)
	defer watchers.Close()

	subID, events := bus.Subscribe()
	defer bus.Unsubscribe(subID)

	if err := watchers.Watch("ws-plain", root); err != nil {
		t.Fatalf("watch a directory without git: %v", err)
	}
	drainEvents(events, 300*time.Millisecond)

	stopWrites := make(chan struct{})
	go writeUntilEvent(filepath.Join(root, "notes.md"), "hello", 250*time.Millisecond, stopWrites)

	event := expectEventTopic(t, events, "workspace.files.changed")
	close(stopWrites)
	paths, _ := event.Payload.(map[string]any)["changedRelativePaths"].([]string)
	if !containsPath(paths, "notes.md") {
		t.Fatalf("expected notes.md in changed paths, got %v", paths)
	}
}
