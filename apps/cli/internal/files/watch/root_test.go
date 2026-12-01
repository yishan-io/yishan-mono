package watch

import (
	"context"
	"os/exec"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type lifecycleSink struct{ file, git func() }

func (s lifecycleSink) FilesChanged(FilesChanged) {
	if s.file != nil {
		s.file()
	}
}

func (s lifecycleSink) GitChanged(GitChanged) {
	if s.git != nil {
		s.git()
	}
}

func awaitLifecycle(t *testing.T, done <-chan struct{}) {
	t.Helper()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("lifecycle milestone timed out")
	}
}

func startLifecycle(fn func()) <-chan struct{} {
	done := make(chan struct{})
	go func() { defer close(done); fn() }()
	return done
}

func requireDraining(t *testing.T, done <-chan struct{}) {
	t.Helper()
	select {
	case <-done:
		t.Error("shutdown returned before notification completed")
	default:
	}
}

// The returned milestone is checked at shutdown return, not after a sleep.
func startGuardedLifecycle(t *testing.T, fn func(), completed *atomic.Bool) <-chan struct{} {
	t.Helper()
	return startLifecycle(func() {
		fn()
		if !completed.Load() {
			t.Error("lifecycle returned before gated sequence completed")
		}
	})
}

// Observe the specific caller parked inside the real join, not merely launched
// or paused in a pre-join hook. Gosched is only a yield; the stack is the proof.
func startJoinedLifecycle(t *testing.T, fn func(), completed *atomic.Bool) (<-chan struct{}, string) {
	t.Helper()
	identity := make(chan string, 1)
	done := startGuardedLifecycle(t, func() {
		stack := make([]byte, 1024)
		n := runtime.Stack(stack, false)
		identity <- "goroutine " + strings.Fields(string(stack[:n]))[1] + " "
		fn()
	}, completed)
	return done, <-identity
}

func awaitLifecycleJoin(t *testing.T, done <-chan struct{}, identity string) {
	t.Helper()
	deadline := time.NewTimer(3 * time.Second)
	defer deadline.Stop()
	for {
		stack := make([]byte, 1<<20)
		n := runtime.Stack(stack, true)
		for caller := range strings.SplitSeq(string(stack[:n]), "\n\n") {
			if !strings.HasPrefix(caller, identity) {
				continue
			}
			isParked := strings.Contains(caller, "[semacquire]") || strings.Contains(caller, "[sync.Mutex.Lock]") ||
				strings.Contains(caller, "[sync.WaitGroup.Wait]") || strings.Contains(caller, "[chan receive]")
			isJoin := strings.Contains(caller, "sync.(*WaitGroup).Wait(") ||
				strings.Contains(caller, "sync.(*Once).doSlow(") || strings.Contains(caller, "(*Manager).Watch(")
			if isParked && isJoin {
				return
			}
		}
		select {
		case <-done:
			t.Fatal("lifecycle returned without reaching blocked join")
		case <-deadline.C:
			t.Fatal("caller did not reach blocked join")
		default:
			runtime.Gosched()
		}
	}
}

func newLifecycleEntry(t *testing.T) *rootWatcher {
	t.Helper()
	return New(Config{LinkName: testLinkName}).buildRootWatcher("workspace", t.TempDir())
}

func TestRootWatcher_ActiveStagesDrainRepeatedClose(t *testing.T) {
	for _, stage := range []string{"file", "git"} {
		t.Run(stage, func(t *testing.T) { testLifecycleStage(t, stage) })
	}
}

func testLifecycleStage(t *testing.T, stage string) {
	w := newLifecycleEntry(t)
	entered, release := make(chan struct{}), make(chan struct{})
	var completed atomic.Bool
	gate := func() {
		close(entered)
		<-release
		if stage == "file" {
			completed.Store(true)
		}
	}
	var callbacks atomic.Int32
	emit := w.emitGitChanged
	switch stage {
	case "file":
		w.sink = lifecycleSink{file: gate}
		emit = w.emitFilesChanged
	case "git":
		w.sink = lifecycleSink{git: func() { gate(); callbacks.Add(1); completed.Store(true) }}
	}
	emitted := startLifecycle(emit)
	awaitLifecycle(t, entered)
	first, firstID := startJoinedLifecycle(t, w.close, &completed)
	awaitLifecycle(t, w.done)
	second, secondID := startJoinedLifecycle(t, w.close, &completed)
	awaitLifecycleJoin(t, first, firstID)
	awaitLifecycleJoin(t, second, secondID)
	close(release)
	awaitLifecycle(t, first)
	awaitLifecycle(t, second)
	awaitLifecycle(t, emitted)
	if stage != "file" && callbacks.Load() != 1 {
		t.Error("admitted Git sequence did not complete")
	}
}

func TestRootWatcher_CloseFirstRejectsDelivery(t *testing.T) {
	w := newLifecycleEntry(t)
	w.sink = lifecycleSink{file: func() { t.Error("late file") }, git: func() { t.Error("late Git") }}
	w.close()
	w.emitFilesChanged()
	w.emitGitChanged()
}

func TestRootWatcher_BranchLookupCancelledWithoutLateDelivery(t *testing.T) {
	w := newLifecycleEntry(t)
	entered := make(chan struct{})
	w.pendingAffectsBranch = true
	installGitCommand(w, func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		close(entered)
		<-ctx.Done()
		return exec.CommandContext(ctx, "git", args...), true
	})
	w.sink = lifecycleSink{git: func() { t.Error("late Git") }}
	emitted := startLifecycle(w.emitGitChanged)
	awaitLifecycle(t, entered)
	w.close()
	awaitLifecycle(t, emitted)
}

func TestRootWatcher_AdmittedBeforeInvocationDelaysClose(t *testing.T) {
	w := newLifecycleEntry(t)
	if !w.admitNotification() {
		t.Fatal("admission rejected")
	}
	var completed atomic.Bool
	closed := startGuardedLifecycle(t, w.close, &completed)
	awaitLifecycle(t, w.done)
	requireDraining(t, closed)
	// The admitted sequence has not invoked a callback yet; it still owns a drain slot.
	invoked := false
	w.sink = lifecycleSink{file: func() { invoked = true; completed.Store(true) }}
	func() { defer w.finishNotification(); w.sink.FilesChanged(FilesChanged{}) }()
	awaitLifecycle(t, closed)
	if !invoked || w.admitNotification() {
		t.Fatal("invalid admission ordering")
	}
}
