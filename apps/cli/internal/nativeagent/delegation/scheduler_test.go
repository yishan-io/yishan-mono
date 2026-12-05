package delegation

import (
	"context"
	"errors"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/role"
)

const (
	read  = role.AccessRead
	write = role.AccessWrite
)

func granted(t *testing.T, want bool, slots ...*Slot) {
	t.Helper()
	for i, slot := range slots {
		if got := slot.Granted(); got != want {
			t.Fatalf("slot %d (%s in %s) granted = %v, want %v", i, slot.access, slot.dir, got, want)
		}
	}
}

func TestScheduler_ReadsShareADirectoryUpToTheLimit(t *testing.T) {
	s := NewScheduler(2)
	a, b := s.Request(read, "/w"), s.Request(read, "/w")
	c := s.Request(read, "/other")
	granted(t, true, a, b)
	granted(t, false, c)

	a.Release()
	granted(t, true, c)
}

func TestScheduler_WriteHasItsDirectoryToItself(t *testing.T) {
	s := NewScheduler(4)
	reader := s.Request(read, "/w")
	writer := s.Request(write, "/w")
	laterReader := s.Request(read, "/w")
	elsewhere := s.Request(write, "/other")
	granted(t, true, reader, elsewhere)
	// The waiting writer keeps the reader that came after it waiting.
	granted(t, false, writer, laterReader)

	reader.Release()
	granted(t, true, writer)
	granted(t, false, laterReader)
	writer.Release()
	granted(t, true, laterReader)
}

func TestScheduler_WritesInOneDirectoryTakeTurnsInOrder(t *testing.T) {
	s := NewScheduler(4)
	first, second, third := s.Request(write, "/w"), s.Request(write, "/w/"), s.Request(write, "/w")
	granted(t, true, first)
	granted(t, false, second, third)
	first.Release()
	granted(t, true, second)
	granted(t, false, third)
}

func TestScheduler_ReadAtTheLimitDoesNotHoldUpOtherDirectories(t *testing.T) {
	s := NewScheduler(1)
	held := s.Request(read, "/a")
	waitingRead := s.Request(read, "/b")
	laterRead := s.Request(read, "/c")
	writeElsewhere := s.Request(write, "/d")
	granted(t, true, held, writeElsewhere)
	granted(t, false, waitingRead, laterRead)

	held.Release()
	// Reads waiting for the limit are served in order.
	granted(t, true, waitingRead)
	granted(t, false, laterRead)
}

func TestScheduler_ReadAtTheLimitKeepsLaterRunsInItsDirectoryWaiting(t *testing.T) {
	s := NewScheduler(1)
	held := s.Request(read, "/a")
	waitingRead := s.Request(read, "/c")
	writeAfter := s.Request(write, "/c")
	granted(t, false, waitingRead, writeAfter)

	held.Release()
	granted(t, true, waitingRead)
	granted(t, false, writeAfter)
	waitingRead.Release()
	granted(t, true, writeAfter)
}

func TestScheduler_WaitReturnsWhenGranted(t *testing.T) {
	s := NewScheduler(1)
	held := s.Request(write, "/w")
	waiting := s.Request(write, "/w")
	done := make(chan error, 1)
	go func() { done <- waiting.Wait(t.Context()) }()
	held.Release()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Wait did not return after the slot was granted")
	}
	if err := held.Wait(t.Context()); !errors.Is(err, ErrNotWaiting) {
		t.Fatalf("Wait on a released slot = %v, want ErrNotWaiting", err)
	}
}

func TestScheduler_CancelledWaitLeavesTheLine(t *testing.T) {
	s := NewScheduler(4)
	held := s.Request(write, "/w")
	cancelled := s.Request(write, "/w")
	next := s.Request(write, "/w")
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := cancelled.Wait(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("Wait = %v, want context.Canceled", err)
	}
	held.Release()
	granted(t, false, cancelled)
	granted(t, true, next)
}

func TestScheduler_ReadYieldsItsPlaceWhileWaitingForTheUser(t *testing.T) {
	s := NewScheduler(1)
	asking := s.Request(read, "/w")
	other := s.Request(read, "/w")
	granted(t, false, other)

	asking.Yield()
	granted(t, true, other)
	if err := asking.Wait(t.Context()); !errors.Is(err, ErrNotWaiting) {
		t.Fatalf("Wait before Resume = %v, want ErrNotWaiting", err)
	}
	asking.Resume()
	granted(t, false, asking)
	other.Release()
	granted(t, true, asking)
}

func TestScheduler_WriteKeepsItsDirectoryWhileWaitingForTheUser(t *testing.T) {
	s := NewScheduler(1)
	asking := s.Request(write, "/w")
	reader := s.Request(read, "/w")
	asking.Yield()
	granted(t, true, asking)
	granted(t, false, reader)
	asking.Resume() // nothing to resume
	asking.Release()
	granted(t, true, reader)
}

func TestScheduler_ReleaseIsIdempotent(t *testing.T) {
	s := NewScheduler(1)
	slot := s.Request(read, "/w")
	slot.Release()
	slot.Release()
	next := s.Request(read, "/w")
	granted(t, true, next)
	if len(s.dirs) != 1 || s.reads != 1 {
		t.Fatalf("dirs = %v, reads = %d", s.dirs, s.reads)
	}
}
