package watch

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
)

func TestManager_RegistryOverlappingCallers(t *testing.T) {
	for _, pair := range []string{"close-close", "unwatch-unwatch", "close-unwatch", "unwatch-close"} {
		t.Run(pair, func(t *testing.T) { testRegistryCallers(t, pair) })
	}
}

func testRegistryCallers(t *testing.T, pair string) {
	m := New(Config{LinkName: testLinkName})
	w := newLifecycleEntry(t)
	m.roots[w.path] = w
	entered, release := make(chan struct{}), make(chan struct{})
	var completed atomic.Bool
	w.sink = lifecycleSink{file: func() { close(entered); <-release; completed.Store(true) }}
	emitted := startLifecycle(w.emitFilesChanged)
	awaitLifecycle(t, entered)
	unwatch := func() { m.Unwatch(w.path) }
	firstCall, secondCall := m.Close, m.Close
	switch pair {
	case "unwatch-unwatch":
		firstCall, secondCall = unwatch, unwatch
	case "close-unwatch":
		secondCall = unwatch
	case "unwatch-close":
		firstCall = unwatch
	}
	first, firstID := startJoinedLifecycle(t, firstCall, &completed)
	awaitLifecycle(t, w.done)
	second, secondID := startJoinedLifecycle(t, secondCall, &completed)
	awaitLifecycleJoin(t, first, firstID)
	awaitLifecycleJoin(t, second, secondID)
	close(release)
	awaitLifecycle(t, first)
	awaitLifecycle(t, second)
	awaitLifecycle(t, emitted)
}

func TestManager_SamePathReplacementWaitsAndRegistryReopens(t *testing.T) {
	m := New(Config{LinkName: testLinkName})
	w := newLifecycleEntry(t)
	initGitRepo(t, w.path)
	m.roots[w.path] = w
	entered, release := make(chan struct{}), make(chan struct{})
	var completed atomic.Bool
	w.sink = lifecycleSink{file: func() { close(entered); <-release; completed.Store(true) }}
	emitted := startLifecycle(w.emitFilesChanged)
	awaitLifecycle(t, entered)
	cleanupEntered, cleanupRelease := make(chan struct{}), make(chan struct{})
	w.beforeRegistryCleanup = func() { close(cleanupEntered); <-cleanupRelease }
	closed, closeID := startJoinedLifecycle(t, m.Close, &completed)
	awaitLifecycle(t, w.done)
	var watchErr error
	watched, watchID := startJoinedLifecycle(t, func() { watchErr = m.Watch("replacement", w.path) }, &completed)
	awaitLifecycleJoin(t, closed, closeID)
	awaitLifecycleJoin(t, watched, watchID)
	close(release)
	awaitLifecycle(t, cleanupEntered)
	awaitLifecycle(t, watched)
	awaitLifecycle(t, emitted)
	if watchErr != nil {
		t.Fatal(watchErr)
	}
	assertReplacementSurvivesCleanup(t, m, w, cleanupRelease, closed)
}

func assertReplacementSurvivesCleanup(
	t *testing.T,
	m *Manager,
	w *rootWatcher,
	release chan struct{},
	closed <-chan struct{},
) {
	t.Helper()
	m.mu.Lock()
	replacement := m.roots[w.path]
	m.mu.Unlock()
	if replacement == nil || replacement == w {
		t.Fatal("replacement was not installed before old cleanup")
	}
	close(release)
	awaitLifecycle(t, closed)
	m.mu.Lock()
	retained := m.roots[w.path]
	m.mu.Unlock()
	if retained != replacement || !m.IsWatching(w.path) {
		t.Fatal("replacement removed by old close")
	}
	m.Close()
}

func TestManager_SharedLinkTargetRetainsOtherRoot(t *testing.T) {
	m := New(Config{LinkName: testLinkName})
	shared := t.TempDir()
	first, second := newLinkedLifecycleEntry(t, m, shared), newLinkedLifecycleEntry(t, m, shared)
	m.mu.Lock()
	registration := m.linkTargets[first.linkTarget]
	m.mu.Unlock()
	m.Unwatch(first.path)
	m.mu.Lock()
	retained := m.linkTargets[second.linkTarget]
	hasSecond := retained != nil && retained.roots[second.path]
	m.mu.Unlock()
	if retained != registration || !hasSecond {
		t.Error("shared context registration not retained")
	}
	m.Close()
}

func newLinkedLifecycleEntry(t *testing.T, m *Manager, shared string) *rootWatcher {
	t.Helper()
	root := t.TempDir()
	initGitRepo(t, root)
	if err := os.Symlink(shared, filepath.Join(root, ".my-context")); err != nil {
		t.Fatal(err)
	}
	if err := m.Watch("workspace", root); err != nil {
		t.Fatal(err)
	}
	return m.roots[root]
}

func TestManager_CloseSealsAllBeforeWaiting(t *testing.T) {
	m := New(Config{LinkName: testLinkName})
	first, second := newLifecycleEntry(t), newLifecycleEntry(t)
	m.roots[first.path], m.roots[second.path] = first, second
	if !first.admitNotification() || !second.admitNotification() {
		t.Fatal("admission rejected")
	}
	closed := startLifecycle(m.Close)
	awaitLifecycle(t, first.done)
	awaitLifecycle(t, second.done)
	if first.admitNotification() || second.admitNotification() {
		t.Fatal("close did not seal all entries")
	}
	first.finishNotification()
	second.finishNotification()
	awaitLifecycle(t, closed)
}
