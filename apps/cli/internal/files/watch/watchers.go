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

type worktreeWatcher struct {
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
	contextDir              string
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

type contextWatchRegistration struct {
	watcher        *fswatch.Watcher
	workspacePaths map[string]bool
}

type Manager struct {
	mu        sync.Mutex
	entries   map[string]*worktreeWatcher
	contexts  map[string]*contextWatchRegistration
	listeners listeners
	git       Git
	linkName  string
}

// New builds a Manager. Register listeners before the first Watch.
func New(cfg Config) *Manager {
	gitService := cfg.Git
	if gitService == nil {
		gitService = git.New()
	}
	return &Manager{
		entries:  make(map[string]*worktreeWatcher),
		contexts: make(map[string]*contextWatchRegistration),
		git:      gitService,
		linkName: cfg.LinkName,
	}
}

// OnFilesChanged registers a listener for debounced file changes. Call it
// before the first Watch. Listeners run on watcher goroutines one after another
// and must not synchronously call Watch, Unwatch, or Close.
func (ws *Manager) OnFilesChanged(listener func(FilesChanged)) {
	ws.mu.Lock()
	defer ws.mu.Unlock()
	ws.listeners.files = append(ws.listeners.files, listener)
}

// OnGitChanged registers a listener for debounced Git metadata changes. The
// rules of OnFilesChanged apply.
func (ws *Manager) OnGitChanged(listener func(GitChanged)) {
	ws.mu.Lock()
	defer ws.mu.Unlock()
	ws.listeners.git = append(ws.listeners.git, listener)
}

// IsWatching reports whether a watcher is currently registered for the given
// worktree path.
func (ws *Manager) IsWatching(worktreePath string) bool {
	ws.mu.Lock()
	defer ws.mu.Unlock()
	entry := ws.entries[worktreePath]
	return entry != nil && !entry.isClosing()
}

// Watch registers a root under id, waiting for any closing same-path entry first.
// Owning callbacks must not call this synchronously.
func (ws *Manager) Watch(id string, worktreePath string) error {
	for {
		ws.mu.Lock()
		previous := ws.entries[worktreePath]
		if previous != nil && previous.isClosing() {
			ws.mu.Unlock()
			<-previous.closeDone
			ws.removeClosedEntry(previous)
			continue
		}
		if previous != nil {
			ws.mu.Unlock()
			return nil
		}
		entry, err := ws.newWorktreeWatcher(id, worktreePath)
		if err == nil {
			ws.entries[worktreePath] = entry
			ws.registerContextWatcher(entry)
		}
		ws.mu.Unlock()
		return err
	}
}

func (ws *Manager) newWorktreeWatcher(id string, worktreePath string) (*worktreeWatcher, error) {
	gitEntry := filepath.Join(worktreePath, ".git")
	if _, err := os.Stat(gitEntry); err != nil {
		return nil, fmt.Errorf("inspect workspace git entry: %w", err)
	}
	entry := ws.buildWorktreeWatcher(id, worktreePath)
	backend, err := fswatch.New(fswatch.Config{
		RecursivePaths: []string{entry.path}, NonRecursivePaths: nonRecursiveWatchPaths(entry),
		ShouldWatchDir: entry.shouldWatchWorkspaceDir, ShouldDescendDir: entry.shouldWatchWorkspaceDirWithoutGitIgnore,
		OnPathChanged: entry.handleChangedPath,
		OnError:       func(err error) { log.Warn().Err(err).Str("path", worktreePath).Msg("workspace watcher error") },
	})
	if err != nil {
		entry.seal(nil)
		log.Warn().Err(err).Str("path", worktreePath).Msg("failed to create workspace watcher")
		return nil, fmt.Errorf("create workspace watcher: %w", err)
	}
	entry.backend = backend
	return entry, nil
}

func (ws *Manager) buildWorktreeWatcher(id string, worktreePath string) *worktreeWatcher {
	gitContext, cancelGit := context.WithCancel(context.Background())
	entry := &worktreeWatcher{
		gitContext: gitContext, gitCancel: cancelGit,
		id: id, linkName: ws.linkName, path: worktreePath, resolvedGitDir: ResolveGitDir(worktreePath),
		sink:    &ws.listeners,
		readyAt: time.Now().Add(watcherStartupLag), done: make(chan struct{}),
		ignoredPaths: make(map[string]bool), gitService: ws.git,
	}

	if ws.linkName == "" {
		return entry
	}
	contextLinkPath := filepath.Join(worktreePath, ws.linkName)
	if target, err := filepath.EvalSymlinks(contextLinkPath); err == nil {
		if info, statErr := os.Stat(target); statErr == nil && info.IsDir() {
			entry.contextDir = target
		}
	}
	return entry
}

func (ws *Manager) registerContextWatcher(entry *worktreeWatcher) {
	if entry.contextDir == "" {
		return
	}

	registration, ok := ws.contexts[entry.contextDir]
	if ok {
		registration.workspacePaths[entry.path] = true
		return
	}

	contextDir := entry.contextDir
	watcher, err := fswatch.New(fswatch.Config{
		RecursivePaths: []string{contextDir},
		OnPathChanged: func(changedPath string) {
			ws.handleSharedContextPathChanged(contextDir, changedPath)
		},
		OnError: func(err error) {
			log.Warn().Err(err).Str("path", contextDir).Msg("shared context watcher error")
		},
	})
	if err != nil {
		log.Warn().Err(err).Str("path", contextDir).Msg("failed to create shared context watcher")
		return
	}

	ws.contexts[contextDir] = &contextWatchRegistration{
		watcher:        watcher,
		workspacePaths: map[string]bool{entry.path: true},
	}
}

func (ws *Manager) handleSharedContextPathChanged(contextDir string, changedPath string) {
	ws.mu.Lock()
	registration, ok := ws.contexts[contextDir]
	if !ok {
		ws.mu.Unlock()
		return
	}

	watchers := make([]*worktreeWatcher, 0, len(registration.workspacePaths))
	for workspacePath := range registration.workspacePaths {
		if entry, ok := ws.entries[workspacePath]; ok {
			watchers = append(watchers, entry)
		}
	}
	ws.mu.Unlock()

	for _, watcher := range watchers {
		watcher.handleChangedPath(changedPath)
	}
}

func ResolveGitDir(worktreePath string) string {
	gitEntry := filepath.Join(worktreePath, ".git")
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
		gitDirPath = filepath.Join(worktreePath, gitDirPath)
	}

	resolved := filepath.Clean(gitDirPath)
	if _, err := os.Stat(resolved); err != nil {
		return gitEntry
	}

	return resolved
}
