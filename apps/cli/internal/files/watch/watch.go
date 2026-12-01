package watch

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/files/watch/fswatch"
	"yishan/apps/cli/internal/git"
)

const (
	watcherDebounce         = 200 * time.Millisecond
	watcherStartupLag       = 300 * time.Millisecond
	gitInfoExcludeRel       = ".git/info/exclude"
	maxChangedPathsPerEvent = 250
)

// FilesChanged reports changed paths under one watched root. Paths are
// slash-separated and relative to Root; an empty list means "refresh all".
type FilesChanged struct {
	ID    string
	Root  string
	Paths []string
}

// GitChanged reports a change to the Git metadata of one watched root.
type GitChanged struct {
	ID            string
	Root          string
	AffectsBranch bool
	// Branch is the current branch when AffectsBranch is set.
	Branch string
}

// notifier receives the debounced events of one root.
type notifier interface {
	FilesChanged(FilesChanged)
	GitChanged(GitChanged)
}

// listeners fans events out to the functions registered on the Manager.
type listeners struct {
	files []func(FilesChanged)
	git   []func(GitChanged)
}

func (l *listeners) FilesChanged(event FilesChanged) {
	for _, listener := range l.files {
		listener(event)
	}
}

func (l *listeners) GitChanged(event GitChanged) {
	for _, listener := range l.git {
		listener(event)
	}
}

// Config configures a Manager.
type Config struct {
	// Git classifies ignored paths and reads HEAD. Nil uses git.New().
	Git Git
	// LinkName names a symlinked directory inside each root that is followed
	// and always watched, even when Git ignores it. Changes under its target
	// are reported as LinkName/<path>. Empty disables link following.
	LinkName string
}

// Git leaves command protocol to Git and scheduling policy to the watcher.
type Git interface {
	WorktreeReady(context.Context, string) error
	CheckIgnoredPaths(context.Context, string, []string) (map[string]bool, error)
	HeadName(context.Context, string) (string, error)
}

// rootWatcher owns one root: its backend, path queue, ignore cache, timers,
// and Git command cancellation.
type rootWatcher struct {
	mu            sync.Mutex
	notifications sync.WaitGroup
	closeOnce     sync.Once
	closeDone     chan struct{}
	// beforeRegistryCleanup is an optional drain-to-registry handoff barrier.
	beforeRegistryCleanup   func()
	sharedBackend           *fswatch.Watcher
	id                      string
	linkName                string
	path                    string
	linkTarget              string
	resolvedGitDir          string
	sink                    notifier
	fileTimer               *time.Timer
	gitTimer                *time.Timer
	pendingAffectsBranch    bool
	readyAt                 time.Time
	changedPaths            []string
	hasChangedPathsOverflow bool
	done                    chan struct{}
	ignoredPaths            map[string]bool
	gitIgnoreUsable         *bool
	ignoreGeneration        uint64
	ignoreProbeDone         chan struct{}
	gitCancel               context.CancelFunc
	isClosed                bool
	ordinaryPending         map[string]bool
	ordinaryOrder           []string
	hasPendingGit           bool
	ordinaryInflight        map[string]bool
	ordinaryTimer           *time.Timer
	isOrdinaryActive        bool
	hasOrdinaryOverflow     bool
	gitContext              context.Context
	gitService              Git
	backend                 *fswatch.Watcher
}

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
		id: id, linkName: m.linkName, path: root, resolvedGitDir: ResolveGitDir(root),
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

func ResolveGitDir(root string) string {
	gitEntry := filepath.Join(root, ".git")
	info, err := os.Lstat(gitEntry)
	if err != nil {
		return gitEntry
	}

	if info.IsDir() {
		return gitEntry
	}

	content, err := os.ReadFile(gitEntry)
	if err != nil {
		return gitEntry
	}

	line := strings.TrimSpace(string(content))
	gitDirPath, ok := strings.CutPrefix(line, "gitdir: ")
	if !ok {
		return gitEntry
	}

	if !filepath.IsAbs(gitDirPath) {
		gitDirPath = filepath.Join(root, gitDirPath)
	}

	resolved := filepath.Clean(gitDirPath)
	if _, err := os.Stat(resolved); err != nil {
		return gitEntry
	}

	return resolved
}
