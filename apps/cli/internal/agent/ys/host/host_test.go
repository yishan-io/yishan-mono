package host

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"testing"
	"time"
)

func TestNewRequiresPaths(t *testing.T) {
	for _, opts := range []Options{{SessionsRoot: "/s"}, {AgentDir: "/a"}} {
		_, err := New(t.Context(), opts)
		var invalid *InvalidOptionsError
		if !errors.As(err, &invalid) {
			t.Fatalf("New(%+v) err = %v, want InvalidOptionsError", opts, err)
		}
	}
}

func openFDs() int {
	entries, _ := os.ReadDir("/dev/fd")
	return len(entries)
}

func TestConcurrentSessionsReleaseResources(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("fd accounting reads /dev/fd")
	}
	f := newFixture(t, fixtureOptions{})
	warm := f.open(t, "warmup", f.workspace(t, "warmup"), f.fauxModel(t, 0, reply("ok")))
	promptAndWait(t, warm, "hi")
	warm.Stop()
	baseGoroutines, baseFDs := baselineCounts()

	const sessions = 16
	var wg sync.WaitGroup
	errs := make(chan error, sessions)
	models := make([]ModelRef, sessions)
	for i := range sessions {
		models[i] = f.fauxModel(t, 0, callTool("ls", map[string]any{"path": "."}), reply(fmt.Sprintf("done %d", i)))
	}
	for i := range sessions {
		cwd := f.workspace(t, fmt.Sprintf("w%d", i))
		wg.Go(func() { errs <- runToolSession(t, f, i, cwd, models[i]) })
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Error(err)
		}
	}
	goroutines, fds := settledCounts(baseGoroutines, baseFDs)
	if goroutines > baseGoroutines+2 || fds > baseFDs {
		t.Fatalf("leak: goroutines %d -> %d, fds %d -> %d", baseGoroutines, goroutines, baseFDs, fds)
	}
}

// runToolSession runs on its own goroutine, so it reports errors instead of
// failing the test.
func runToolSession(t *testing.T, f *fixture, i int, cwd string, model ModelRef) error {
	session, err := f.host.Open(t.Context(), OpenOptions{SessionID: fmt.Sprintf("s%d", i), CWD: cwd, Model: model})
	if err != nil {
		return err
	}
	defer session.Stop()
	if _, err := session.Prompt(t.Context(), "list files", PromptOptions{}); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	if err := session.inner.WaitForIdle(ctx); err != nil {
		return err
	}
	if got := lastReply(session); got != fmt.Sprintf("done %d", i) {
		return fmt.Errorf("session %d replied %q", i, got)
	}
	return nil
}

// baselineCounts samples goroutines and fds once lazily started background
// work has settled.
func baselineCounts() (int, int) {
	time.Sleep(200 * time.Millisecond)
	runtime.GC()
	return runtime.NumGoroutine(), openFDs()
}

// settledCounts waits for asynchronous teardown to bring the counts back to
// the baseline, then reports them.
func settledCounts(baseGoroutines, baseFDs int) (int, int) {
	var goroutines, fds int
	for range 50 {
		runtime.GC()
		goroutines, fds = runtime.NumGoroutine(), openFDs()
		if goroutines <= baseGoroutines+2 && fds <= baseFDs {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	return goroutines, fds
}

func TestOpenRejectsDuplicateSessionID(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "dup")
	model := f.fauxModel(t, 0, reply("ok"))
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Go(func() {
			_, err := f.host.Open(t.Context(), OpenOptions{SessionID: "same", CWD: cwd, Model: model})
			results <- err
		})
	}
	wg.Wait()
	close(results)
	var opened, rejected int
	for err := range results {
		switch {
		case err == nil:
			opened++
		case errors.Is(err, ErrSessionExists):
			rejected++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if opened != 1 || rejected != 1 {
		t.Fatalf("opened=%d rejected=%d, want 1 and 1", opened, rejected)
	}
}

func TestCloseStopsOpenSessionsAndRejectsOpen(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "a", f.workspace(t, "a"), f.fauxModel(t, 0, reply("ok")))
	f.host.Close()
	if _, err := session.Prompt(t.Context(), "hi", PromptOptions{}); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("prompt after host close: %v", err)
	}
	if _, err := f.host.Open(t.Context(), OpenOptions{SessionID: "b", CWD: f.workspace(t, "b")}); !errors.Is(err, ErrHostClosed) {
		t.Fatalf("open after host close: %v", err)
	}
}

func TestSessionWritesNothingOutsideConfiguredDirs(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "quiet")
	session := f.open(t, "q", cwd, f.fauxModel(t, 0, reply("ok")))
	promptAndWait(t, session, "hi")
	session.Stop()
	for _, path := range []string{f.pigHome, filepath.Join(cwd, ".pig"), filepath.Join(f.host.opts.AgentDir, "auth.json")} {
		if _, err := os.Stat(path); err == nil {
			t.Errorf("host created %s", path)
		}
	}
}
