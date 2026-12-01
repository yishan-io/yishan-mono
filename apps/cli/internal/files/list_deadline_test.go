package files

import (
	"context"
	"errors"
	"io/fs"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestFS_List_CancellationStopsSubsequentOperations(t *testing.T) {
	for _, stage := range []string{"before", "probe", "normal", "ignored", "walk"} {
		t.Run(stage, func(t *testing.T) {
			svc := NewFS(nil)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			calls := 0
			svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
				calls++
				if (stage == "probe" && calls == 1) || (stage == "normal" && calls == 2) ||
					(stage == "ignored" && calls == 3) {
					cancel()
				}
				return exec.CommandContext(ctx, "/bin/sh", "-c", "printf true"), stage != "walk"
			}
			svc.walkDir = func(root string, visit fs.WalkDirFunc) error {
				cancel()
				return filepath.WalkDir(root, visit)
			}
			if stage == "before" {
				cancel()
			}
			entries, err := svc.List(ctx, t.TempDir(), "", true)
			if !errors.Is(err, context.Canceled) || entries != nil {
				t.Fatalf("entries=%v err=%v", entries, err)
			}
			if stage == "before" && calls != 0 {
				t.Fatalf("started %d commands after cancel", calls)
			}
		})
	}
}

func TestFS_List_DeadlineStopsSubprocessWithoutWalking(t *testing.T) {
	svc := NewFS(nil)
	svc.gitCommand = scriptedGit("exec sleep 10", "", "", true)
	svc.walkDir = func(string, fs.WalkDirFunc) error { t.Error("walk after timeout"); return nil }
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	started := time.Now()
	entries, err := svc.List(ctx, t.TempDir(), "", true)
	if !errors.Is(err, context.DeadlineExceeded) || entries != nil {
		t.Fatalf("entries=%v err=%v", entries, err)
	}
	if time.Since(started) > time.Second {
		t.Fatal("subprocess did not stop promptly")
	}
}

func TestFS_List_FallbackHasIndependentBoundedDeadline(t *testing.T) {
	svc := NewFS(nil)
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	var scanCtx context.Context
	svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		scanCtx = ctx
		return nil, false
	}
	svc.walkDir = func(root string, visit fs.WalkDirFunc) error {
		deadline, hasDeadline := scanCtx.Deadline()
		callerDeadline, _ := ctx.Deadline()
		if !hasDeadline || !deadline.After(callerDeadline) {
			t.Error("fallback inherited first waiter deadline")
		}
		<-scanCtx.Done()
		return filepath.WalkDir(root, visit)
	}
	entries, err := svc.List(ctx, t.TempDir(), "", true)
	if !errors.Is(err, context.DeadlineExceeded) || entries != nil {
		t.Fatalf("entries=%v err=%v", entries, err)
	}
}

func TestFS_List_CancellationRetainsWorkerOwnership(t *testing.T) {
	svc := NewFS(nil)
	svc.gitCommand = scriptedGit("", "", "", false)
	entered, release := make(chan struct{}), make(chan struct{})
	svc.walkDir = func(root string, visit fs.WalkDirFunc) error {
		close(entered)
		<-release
		return filepath.WalkDir(root, visit)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	completed := make(chan error, 1)
	root := t.TempDir()
	go func() { _, err := svc.List(ctx, root, "", true); completed <- err }()
	<-entered
	cancel()
	if err := <-completed; !errors.Is(err, context.Canceled) {
		t.Fatalf("err=%v", err)
	}
	// The canceled waiter returns, but the coordinator must retain ownership.
	svc.mu.Lock()
	active := len(svc.recursiveScans)
	var scan *recursiveScan
	for _, owned := range svc.recursiveScans {
		scan = owned
	}
	svc.mu.Unlock()
	if active != 1 {
		t.Fatalf("active scans=%d", active)
	}

	close(release)
	<-scan.done
}

func TestFS_List_RecursiveScanHasNamedTotalDeadline(t *testing.T) {
	svc := NewFS(nil)
	var deadline time.Time
	svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		var hasDeadline bool
		deadline, hasDeadline = ctx.Deadline()
		if !hasDeadline {
			t.Error("missing total scan deadline")
		}
		return nil, false
	}
	svc.walkDir = func(string, fs.WalkDirFunc) error { return nil }
	started := time.Now()
	if _, err := svc.List(context.Background(), t.TempDir(), "", true); err != nil {
		t.Fatal(err)
	}
	if duration := deadline.Sub(started); duration <= 0 || duration > recursiveListTimeout+time.Second {
		t.Fatalf("unexpected deadline: %v", duration)
	}
}
