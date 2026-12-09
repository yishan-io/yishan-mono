package watch

import (
	"context"
	"os"
	"sync"
	"time"
	"yishan/apps/cli/internal/files/watch/fswatch"
	"yishan/apps/cli/internal/git"
)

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
	layout                  git.Layout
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
	gitClient               Git
	// noGit marks a plain directory: no path is git-ignored there.
	noGit   bool
	backend *fswatch.Watcher
}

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

// admitNotification registers the entire sequence before callbacks run. Close
// seals under mu, so Wait cannot race a later positive WaitGroup.Add.
func (w *rootWatcher) admitNotification() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.isClosed || w.commandParent().Err() != nil {
		return false
	}
	w.notifications.Add(1)
	return true
}

func (w *rootWatcher) finishNotification() {
	w.notifications.Done()
}

func (w *rootWatcher) hasRootDirectory() bool {
	info, err := os.Stat(w.path)
	return err == nil && info.IsDir()
}
