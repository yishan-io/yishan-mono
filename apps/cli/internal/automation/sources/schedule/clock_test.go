package schedule

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const testWait = 2 * time.Second

func newTestClock(t *testing.T, snapshot SnapshotFunc, claim ClaimFunc) *Clock {
	t.Helper()
	clock, err := NewClock(snapshot, claim)
	if err != nil {
		t.Fatalf("NewClock: %v", err)
	}
	t.Cleanup(clock.Close)
	return clock
}

func startClock(t *testing.T, clock *Clock) {
	t.Helper()
	if err := clock.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
}

func awaitSignal[T any](t *testing.T, ch <-chan T, what string) T {
	t.Helper()
	select {
	case value := <-ch:
		return value
	case <-time.After(testWait):
		t.Fatalf("timed out waiting for %s", what)
	}
	var zero T
	return zero
}

func assertNoSignal[T any](t *testing.T, ch <-chan T, what string) {
	t.Helper()
	select {
	case <-ch:
		t.Fatalf("unexpected %s", what)
	case <-time.After(50 * time.Millisecond):
	}
}

func occurrence(ruleID string, due time.Time) []Occurrence {
	return []Occurrence{{RuleID: ruleID, Due: due}}
}

func hasOccurrence(occurrences []Occurrence, ruleID string, due time.Time) bool {
	for _, occurrence := range occurrences {
		if occurrence.RuleID == ruleID && occurrence.Due.Equal(due) {
			return true
		}
	}
	return false
}

// snapshotRecorder serves a settable schedule and records the protected sets it saw.
type snapshotRecorder struct {
	mu        sync.Mutex
	schedule  []Occurrence
	protected chan []Occurrence
}

func newSnapshotRecorder(schedule []Occurrence) *snapshotRecorder {
	return &snapshotRecorder{schedule: schedule, protected: make(chan []Occurrence, 16)}
}

func (r *snapshotRecorder) set(schedule []Occurrence) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.schedule = schedule
}

func (r *snapshotRecorder) snapshot(_ context.Context, protected []Occurrence) ([]Occurrence, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.protected <- append([]Occurrence(nil), protected...)
	return r.schedule, nil
}

// claimRecorder reports each claimed due time and answers with next.
func claimRecorder(claimed chan<- time.Time, next func() time.Time) ClaimFunc {
	return func(_ context.Context, _ string, due time.Time) (time.Time, error) {
		claimed <- due
		return next(), nil
	}
}

func TestClock_FiresAtDueTimeAndRearms(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	nextDue := time.Now().Add(time.Hour)
	recorder := newSnapshotRecorder(occurrence("rule", due))
	claimed := make(chan time.Time, 2)
	clock := newTestClock(t, recorder.snapshot, claimRecorder(claimed, func() time.Time { return nextDue }))
	startClock(t, clock)

	if got := awaitSignal(t, claimed, "claim"); !got.Equal(due) {
		t.Fatalf("claimed due = %s, want %s", got, due)
	}
	assertNoSignal(t, claimed, "second claim")
	clock.Refresh()
	if protected := awaitSignal(t, recorder.protected, "start snapshot"); len(protected) != 0 {
		t.Fatalf("start snapshot protected %+v", protected)
	}
	if protected := awaitSignal(t, recorder.protected, "refresh snapshot"); !hasOccurrence(protected, "rule", nextDue) {
		t.Fatalf("rule was not re-armed at %s: %+v", nextDue, protected)
	}
}

func TestClock_RefreshArmsChangedSchedulePromptly(t *testing.T) {
	recorder := newSnapshotRecorder(nil)
	claimed := make(chan time.Time, 1)
	clock := newTestClock(t, recorder.snapshot,
		claimRecorder(claimed, func() time.Time { return time.Now().Add(time.Hour) }))
	startClock(t, clock)
	assertNoSignal(t, claimed, "claim of an empty schedule")

	recorder.set(occurrence("rule", time.Now().Add(30*time.Millisecond)))
	clock.Refresh()
	awaitSignal(t, claimed, "claim of the new rule")
}

func TestClock_RefreshProtectsArmedOccurrencesAndDropsRemovedRules(t *testing.T) {
	due := time.Now().Add(time.Hour)
	recorder := newSnapshotRecorder(occurrence("rule", due))
	clock := newTestClock(t, recorder.snapshot,
		func(context.Context, string, time.Time) (time.Time, error) { return time.Time{}, nil })
	startClock(t, clock)
	awaitSignal(t, recorder.protected, "start snapshot")

	clock.Refresh()
	if protected := awaitSignal(t, recorder.protected, "refresh"); !hasOccurrence(protected, "rule", due) {
		t.Fatalf("armed occurrence was not protected: %+v", protected)
	}
	recorder.set(nil)
	clock.Refresh()
	awaitSignal(t, recorder.protected, "refresh with removal")
	clock.Refresh()
	if protected := awaitSignal(t, recorder.protected, "refresh after removal"); len(protected) != 0 {
		t.Fatalf("removed rule stayed armed: %+v", protected)
	}
}

func TestClock_StartSkipsExpiredOccurrences(t *testing.T) {
	recorder := newSnapshotRecorder(occurrence("rule", time.Now().Add(-time.Minute)))
	clock := newTestClock(t, recorder.snapshot, func(context.Context, string, time.Time) (time.Time, error) {
		t.Error("claim must not run for an expired startup occurrence")
		return time.Time{}, nil
	})
	startClock(t, clock)
	awaitSignal(t, recorder.protected, "start snapshot")
	assertNoSignal(t, recorder.protected, "reconcile of an expired occurrence")
}

func TestClock_SkipsOccurrencesOlderThanDueCutoffAndReconciles(t *testing.T) {
	var offset atomic.Int64
	due := time.Now().Add(50 * time.Millisecond)
	recorder := newSnapshotRecorder(occurrence("rule", due))
	clock := newTestClock(t, recorder.snapshot, func(context.Context, string, time.Time) (time.Time, error) {
		t.Error("stale occurrence was claimed")
		return time.Time{}, nil
	})
	clock.now = func() time.Time { return time.Now().Add(time.Duration(offset.Load())) }
	startClock(t, clock)
	awaitSignal(t, recorder.protected, "start snapshot")
	offset.Store(int64(dueCutoff + time.Second)) // the process slept past the cutoff

	if protected := awaitSignal(t, recorder.protected, "reconcile"); len(protected) != 0 {
		t.Fatalf("stale occurrence stayed protected: %+v", protected)
	}
}

func TestClock_RejectedClaimReconciles(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	recorder := newSnapshotRecorder(occurrence("rule", due))
	clock := newTestClock(t, recorder.snapshot, func(context.Context, string, time.Time) (time.Time, error) {
		return time.Time{}, ErrClaimRejected
	})
	startClock(t, clock)
	awaitSignal(t, recorder.protected, "start snapshot")
	if protected := awaitSignal(t, recorder.protected, "reconcile"); len(protected) != 0 {
		t.Fatalf("rejected occurrence stayed protected: %+v", protected)
	}
}

func TestClock_ClaimsEveryDueRule(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	recorder := newSnapshotRecorder([]Occurrence{{RuleID: "a", Due: due}, {RuleID: "b", Due: due}})
	claimed := make(chan string, 2)
	clock := newTestClock(t, recorder.snapshot, func(_ context.Context, ruleID string, _ time.Time) (time.Time, error) {
		claimed <- ruleID
		return time.Now().Add(time.Hour), nil
	})
	startClock(t, clock)
	got := map[string]bool{awaitSignal(t, claimed, "first claim"): true, awaitSignal(t, claimed, "second claim"): true}
	if !got["a"] || !got["b"] {
		t.Fatalf("claimed %v, want a and b", got)
	}
}

func TestClock_CloseWaitsForBlockedReconcile(t *testing.T) {
	var snapshots atomic.Int32
	blocked := make(chan struct{})
	stopped := make(chan struct{})
	clock := newTestClock(t, func(ctx context.Context, _ []Occurrence) ([]Occurrence, error) {
		if snapshots.Add(1) == 1 {
			return nil, nil
		}
		close(blocked)
		<-ctx.Done()
		close(stopped)
		return nil, ctx.Err()
	}, func(context.Context, string, time.Time) (time.Time, error) { return time.Time{}, nil })
	startClock(t, clock)
	clock.Refresh()
	awaitSignal(t, blocked, "blocked reconcile")
	clock.Close()
	select {
	case <-stopped:
	default:
		t.Fatal("Close returned before the blocked reconcile stopped")
	}
	clock.Close() // idempotent
}

func TestClock_StartFailureReturnsSnapshotError(t *testing.T) {
	want := context.DeadlineExceeded
	clock := newTestClock(t, func(context.Context, []Occurrence) ([]Occurrence, error) { return nil, want },
		func(context.Context, string, time.Time) (time.Time, error) { return time.Time{}, nil })
	if err := clock.Start(); err != want {
		t.Fatalf("Start error = %v, want %v", err, want)
	}
}

func TestNewClock_RequiresCallbacks(t *testing.T) {
	if _, err := NewClock(nil, nil); err == nil {
		t.Fatal("expected an error for missing callbacks")
	}
}
