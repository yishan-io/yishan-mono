package watch

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
	"yishan/apps/cli/internal/files/watch/fswatch"
	"yishan/apps/cli/internal/git"

	"github.com/rs/zerolog/log"
)

// linkTargetWatch is the one backend watcher for a followed link target,
// shared by every root whose link resolves to it.
type linkTargetWatch struct {
	watcher *fswatch.Watcher
	roots   map[string]bool
}

// Manager watches roots. Each root must be a Git working tree: the watcher
// filters paths with git check-ignore and reports Git metadata changes.
type Manager struct {
	mu          sync.Mutex
	roots       map[string]*rootWatcher
	linkTargets map[string]*linkTargetWatch
	listeners   listeners
	git         Git
	linkName    string
}

// New builds a Manager. Register listeners before the first Watch.
func New(cfg Config) *Manager {
	gitService := cfg.Git
	if gitService == nil {
		gitService = git.New()
	}
	return &Manager{
		roots:       make(map[string]*rootWatcher),
		linkTargets: make(map[string]*linkTargetWatch),
		git:         gitService,
		linkName:    cfg.LinkName,
	}
}

// OnFilesChanged registers a listener for debounced file changes. Call it
// before the first Watch. Listeners run on watcher goroutines one after another
// and must not synchronously call Watch, Unwatch, or Close.
func (m *Manager) OnFilesChanged(listener func(FilesChanged)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.listeners.files = append(m.listeners.files, listener)
}

// OnGitChanged registers a listener for debounced Git metadata changes. The
// rules of OnFilesChanged apply.
func (m *Manager) OnGitChanged(listener func(GitChanged)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.listeners.git = append(m.listeners.git, listener)
}

// IsWatching reports whether a watcher is currently registered for the given
// root.
func (m *Manager) IsWatching(root string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	entry := m.roots[root]
	return entry != nil && !entry.isClosing()
}

// Watch registers root, a Git working tree, under id. It waits for a closing
// watcher of the same root first. Owning callbacks must not call it
// synchronously.
func (m *Manager) Watch(id string, root string) error {
	for {
		m.mu.Lock()
		previous := m.roots[root]
		if previous != nil && previous.isClosing() {
			m.mu.Unlock()
			<-previous.closeDone
			m.removeClosedEntry(previous)
			continue
		}
		if previous != nil {
			m.mu.Unlock()
			return nil
		}
		entry, err := m.newRootWatcher(id, root)
		if err == nil {
			m.roots[root] = entry
			m.attachLinkTarget(entry)
		}
		m.mu.Unlock()
		return err
	}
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

func (m *Manager) newRootWatcher(id string, root string) (*rootWatcher, error) {
	gitEntry := filepath.Join(root, ".git")
	if _, err := os.Stat(gitEntry); err != nil {
		return nil, fmt.Errorf("inspect root git entry: %w", err)
	}
	entry := m.buildRootWatcher(id, root)
	backend, err := fswatch.New(fswatch.Config{
		RecursivePaths: []string{entry.path}, NonRecursivePaths: nonRecursiveWatchPaths(entry),
		ShouldWatchDir: entry.shouldWatchDir, ShouldDescendDir: entry.shouldDescendDir,
		OnPathChanged: entry.handleChangedPath,
		OnError:       func(err error) { log.Warn().Err(err).Str("path", root).Msg("root watcher error") },
	})
	if err != nil {
		entry.seal(nil)
		log.Warn().Err(err).Str("path", root).Msg("failed to create root watcher")
		return nil, fmt.Errorf("create root watcher: %w", err)
	}
	entry.backend = backend
	return entry, nil
}

func (m *Manager) buildRootWatcher(id string, root string) *rootWatcher {
	gitContext, cancelGit := context.WithCancel(context.Background())
	entry := &rootWatcher{
		gitContext: gitContext, gitCancel: cancelGit,
		id: id, linkName: m.linkName, path: root, layout: resolveLayout(root),
		sink:    &m.listeners,
		readyAt: time.Now().Add(watcherStartupLag), done: make(chan struct{}),
		ignoredPaths: make(map[string]bool), gitService: m.git,
	}

	if m.linkName == "" {
		return entry
	}
	linkPath := filepath.Join(root, m.linkName)
	if target, err := filepath.EvalSymlinks(linkPath); err == nil {
		if info, statErr := os.Stat(target); statErr == nil && info.IsDir() {
			entry.linkTarget = target
		}
	}
	return entry
}

func nonRecursiveWatchPaths(entry *rootWatcher) []string {
	paths := []string{entry.layout.GitDir}
	gitRefsDir := filepath.Join(entry.layout.GitDir, "refs")
	if info, err := os.Stat(gitRefsDir); err == nil && info.IsDir() {
		paths = append(paths, gitRefsDir)
	}
	return paths
}

// resolveLayout keeps the root/.git fallback when root has no readable Git
// metadata, so the watcher still classifies paths under .git.
func resolveLayout(root string) git.Layout {
	layout, _ := git.ResolveLayout(root)
	return layout
}

func (m *Manager) removeClosedEntry(entry *rootWatcher) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.roots[entry.path] == entry {
		delete(m.roots, entry.path)
	}
}

func (m *Manager) attachLinkTarget(entry *rootWatcher) {
	if entry.linkTarget == "" {
		return
	}

	shared, ok := m.linkTargets[entry.linkTarget]
	if ok {
		shared.roots[entry.path] = true
		return
	}

	target := entry.linkTarget
	watcher, err := fswatch.New(fswatch.Config{
		RecursivePaths: []string{target},
		OnPathChanged: func(changedPath string) {
			m.handleLinkTargetChange(target, changedPath)
		},
		OnError: func(err error) {
			log.Warn().Err(err).Str("path", target).Msg("link target watcher error")
		},
	})
	if err != nil {
		log.Warn().Err(err).Str("path", target).Msg("failed to create link target watcher")
		return
	}

	m.linkTargets[target] = &linkTargetWatch{
		watcher: watcher,
		roots:   map[string]bool{entry.path: true},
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

func (m *Manager) handleLinkTargetChange(target string, changedPath string) {
	m.mu.Lock()
	shared, ok := m.linkTargets[target]
	if !ok {
		m.mu.Unlock()
		return
	}

	watchers := make([]*rootWatcher, 0, len(shared.roots))
	for rootPath := range shared.roots {
		if entry, ok := m.roots[rootPath]; ok {
			watchers = append(watchers, entry)
		}
	}
	m.mu.Unlock()

	for _, watcher := range watchers {
		watcher.handleChangedPath(changedPath)
	}
}
