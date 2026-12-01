package watch

import (
	"context"
	"time"
	"yishan/apps/cli/internal/files/watch/fswatch"
)

func (w *rootWatcher) commandParent() context.Context {
	if w.gitContext != nil {
		return w.gitContext
	}
	return context.Background()
}

func (w *rootWatcher) canNotify() bool {
	w.mu.Lock()
	isClosed := w.isClosed
	w.mu.Unlock()
	return !isClosed && w.hasRootDirectory()
}

// seal closes admission under the same lock used to register notifications.
func (w *rootWatcher) seal(shared *fswatch.Watcher) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.isClosed {
		return
	}
	w.closeDone = make(chan struct{})
	w.sharedBackend = shared
	w.isClosed = true
	if w.gitCancel != nil {
		w.gitCancel()
	}
	if w.done != nil {
		close(w.done)
	}
	for _, timer := range []*time.Timer{w.fileTimer, w.gitTimer, w.ordinaryTimer} {
		if timer != nil {
			timer.Stop()
		}
	}
	w.fileTimer, w.gitTimer, w.ordinaryTimer = nil, nil, nil
	w.changedPaths, w.ordinaryPending, w.ordinaryInflight = nil, nil, nil
	w.hasChangedPathsOverflow, w.hasOrdinaryOverflow = false, false
	w.ordinaryOrder = nil
	w.pendingAffectsBranch, w.hasPendingGit = false, false
	w.ignoredPaths = nil
	w.ignoreGeneration++
}

func (w *rootWatcher) close() {
	w.seal(nil)
	w.closeOnce.Do(func() {
		if w.backend != nil {
			w.backend.Close()
		}
		if w.sharedBackend != nil {
			w.sharedBackend.Close()
		}
		w.notifications.Wait()
		close(w.closeDone)
	})
	<-w.closeDone
}

func (w *rootWatcher) isClosing() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.isClosed
}

// Unwatch seals and drains notifications, including an already-closing entry.
// Owning callbacks must not call this synchronously.
func (m *Manager) Unwatch(root string) {
	m.mu.Lock()
	entry := m.roots[root]
	if entry != nil {
		entry.seal(m.detachLinkTarget(entry))
	}
	m.mu.Unlock()
	if entry != nil {
		entry.close()
		if entry.beforeRegistryCleanup != nil {
			entry.beforeRegistryCleanup()
		}
		m.removeClosedEntry(entry)
	}
}

func (m *Manager) removeClosedEntry(entry *rootWatcher) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.roots[entry.path] == entry {
		delete(m.roots, entry.path)
	}
}

func (m *Manager) detachLinkTarget(entry *rootWatcher) *fswatch.Watcher {
	shared := m.linkTargets[entry.linkTarget]
	if shared == nil {
		return nil
	}
	delete(shared.roots, entry.path)
	if len(shared.roots) != 0 {
		return nil
	}
	delete(m.linkTargets, entry.linkTarget)
	return shared.watcher
}

// Close seals all entries captured under the registry lock before draining any.
// It also joins already-closing entries, but does not disable future Watch calls.
// Owning callbacks must not call this synchronously.
func (m *Manager) Close() {
	m.mu.Lock()
	entries := make([]*rootWatcher, 0, len(m.roots))
	for _, entry := range m.roots {
		entry.seal(m.detachLinkTarget(entry))
		entries = append(entries, entry)
	}
	m.mu.Unlock()
	for _, entry := range entries {
		entry.close()
		if entry.beforeRegistryCleanup != nil {
			entry.beforeRegistryCleanup()
		}
		m.removeClosedEntry(entry)
	}
}
