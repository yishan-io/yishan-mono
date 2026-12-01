package scheduledjob

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const testWait = 2 * time.Second

func testClaim(nextRunAt time.Time) Claim {
	return Claim{
		RunID: "run", ScheduledFor: nextRunAt.Add(-time.Minute), AgentKind: "claude",
		Prompt: "prompt", Model: "model", ProjectPath: "/project", NextRunAt: nextRunAt,
	}
}

func newScheduler(t *testing.T, options SchedulerOptions) *Scheduler {
	t.Helper()
	scheduler, err := NewScheduler(options)
	if err != nil {
		t.Fatalf("NewScheduler: %v", err)
	}
	t.Cleanup(scheduler.Close)
	return scheduler
}

func startScheduler(t *testing.T, scheduler *Scheduler) {
	t.Helper()
	if err := scheduler.Start(); err != nil {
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

func occurrence(jobID string, due time.Time) []ScheduledOccurrence {
	return []ScheduledOccurrence{{JobID: jobID, NextRunAt: due}}
}

func hasOccurrence(jobs []ScheduledOccurrence, jobID string, due time.Time) bool {
	for _, job := range jobs {
		if job.JobID == jobID && job.NextRunAt.Equal(due) {
			return true
		}
	}
	return false
}

// snapshotRecorder serves a settable schedule and records the protected sets it saw.
type snapshotRecorder struct {
	mu        sync.Mutex
	schedule  []ScheduledOccurrence
	protected chan []ScheduledOccurrence
}

func newSnapshotRecorder(schedule []ScheduledOccurrence) *snapshotRecorder {
	return &snapshotRecorder{schedule: schedule, protected: make(chan []ScheduledOccurrence, 16)}
}

func (r *snapshotRecorder) set(schedule []ScheduledOccurrence) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.schedule = schedule
}

func (r *snapshotRecorder) snapshot(_ context.Context, protected []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.protected <- append([]ScheduledOccurrence(nil), protected...)
	return r.schedule, nil
}

func TestScheduler_FiresAtDueTimeAndRearms(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	nextDue := time.Now().Add(time.Hour)
	recorder := newSnapshotRecorder(occurrence("job", due))
	executed := make(chan Claim, 2)
	var claimedDue atomic.Value
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(_ context.Context, _ string, expected time.Time) (Claim, error) {
			claimedDue.Store(expected)
			return testClaim(nextDue), nil
		},
		Execute: func(_ context.Context, claim Claim) { executed <- claim },
	})
	startScheduler(t, scheduler)

	claim := awaitSignal(t, executed, "execution")
	if claim.RunID != "run" || claim.Prompt != "prompt" || claim.ProjectPath != "/project" {
		t.Fatalf("unexpected claim payload: %+v", claim)
	}
	if got := claimedDue.Load().(time.Time); !got.Equal(due) {
		t.Fatalf("claimed due = %s, want %s", got, due)
	}
	assertNoSignal(t, executed, "second execution")
	scheduler.Refresh()
	if protected := awaitSignal(t, recorder.protected, "start snapshot"); len(protected) != 0 {
		t.Fatalf("start snapshot protected %+v", protected)
	}
	if protected := awaitSignal(t, recorder.protected, "refresh snapshot"); !hasOccurrence(protected, "job", nextDue) {
		t.Fatalf("job was not re-armed at %s: %+v", nextDue, protected)
	}
}

func TestScheduler_RefreshArmsChangedSchedulePromptly(t *testing.T) {
	recorder := newSnapshotRecorder(nil)
	executed := make(chan Claim, 1)
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			return testClaim(time.Now().Add(time.Hour)), nil
		},
		Execute: func(_ context.Context, claim Claim) { executed <- claim },
	})
	startScheduler(t, scheduler)
	assertNoSignal(t, executed, "execution of an empty schedule")

	recorder.set(occurrence("job", time.Now().Add(30*time.Millisecond)))
	scheduler.Refresh()
	awaitSignal(t, executed, "execution of the new job")
}

func TestScheduler_RefreshProtectsArmedOccurrencesAndDropsRemovedJobs(t *testing.T) {
	due := time.Now().Add(time.Hour)
	recorder := newSnapshotRecorder(occurrence("job", due))
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim:    func(context.Context, string, time.Time) (Claim, error) { return Claim{}, nil },
		Execute:  func(context.Context, Claim) {},
	})
	startScheduler(t, scheduler)
	awaitSignal(t, recorder.protected, "start snapshot")

	scheduler.Refresh()
	if protected := awaitSignal(t, recorder.protected, "refresh"); !hasOccurrence(protected, "job", due) {
		t.Fatalf("armed occurrence was not protected: %+v", protected)
	}
	recorder.set(nil)
	scheduler.Refresh()
	awaitSignal(t, recorder.protected, "refresh with removal")
	scheduler.Refresh()
	if protected := awaitSignal(t, recorder.protected, "refresh after removal"); len(protected) != 0 {
		t.Fatalf("removed job stayed armed: %+v", protected)
	}
}

func TestScheduler_StartSkipsExpiredOccurrences(t *testing.T) {
	recorder := newSnapshotRecorder(occurrence("job", time.Now().Add(-time.Minute)))
	executed := make(chan Claim, 1)
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			t.Error("Claim must not run for an expired startup occurrence")
			return Claim{}, nil
		},
		Execute: func(_ context.Context, claim Claim) { executed <- claim },
	})
	startScheduler(t, scheduler)
	assertNoSignal(t, executed, "execution of an expired occurrence")
}

func TestScheduler_SkipsOccurrencesOlderThanDueCutoffAndReconciles(t *testing.T) {
	var offset atomic.Int64
	due := time.Now().Add(50 * time.Millisecond)
	recorder := newSnapshotRecorder(occurrence("job", due))
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			t.Error("stale occurrence was claimed")
			return Claim{}, nil
		},
		Execute: func(context.Context, Claim) { t.Error("Execute must not run") },
	})
	scheduler.now = func() time.Time { return time.Now().Add(time.Duration(offset.Load())) }
	startScheduler(t, scheduler)
	awaitSignal(t, recorder.protected, "start snapshot")
	offset.Store(int64(schedulerDueCutoff + time.Second)) // the process slept past the cutoff

	if protected := awaitSignal(t, recorder.protected, "reconcile"); len(protected) != 0 {
		t.Fatalf("stale occurrence stayed protected: %+v", protected)
	}
}

func TestScheduler_NeverRunsAJobConcurrentlyWithItself(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	recorder := newSnapshotRecorder(occurrence("job", due))
	started := make(chan struct{}, 2)
	release := make(chan struct{})
	var claims atomic.Int32
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			claims.Add(1)
			return testClaim(due.Add(60 * time.Millisecond)), nil // next occurrence fires mid-run
		},
		Execute: func(context.Context, Claim) {
			started <- struct{}{}
			<-release
		},
	})
	startScheduler(t, scheduler)
	awaitSignal(t, started, "first run")
	recorder.set(occurrence("job", time.Now().Add(time.Hour)))

	// The overlapping occurrence is skipped and the schedule is re-read without protecting it.
	awaitSignal(t, recorder.protected, "start snapshot")
	if protected := awaitSignal(t, recorder.protected, "overlap reconcile"); len(protected) != 0 {
		t.Fatalf("overlapping occurrence stayed protected: %+v", protected)
	}
	close(release)
	assertNoSignal(t, started, "second run")
	if got := claims.Load(); got != 1 {
		t.Fatalf("claims = %d, want 1", got)
	}
}

func TestScheduler_RejectedClaimReconcilesWithoutExecuting(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	recorder := newSnapshotRecorder(occurrence("job", due))
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim:    func(context.Context, string, time.Time) (Claim, error) { return Claim{}, ErrClaimRejected },
		Execute:  func(context.Context, Claim) { t.Error("Execute must not run") },
	})
	startScheduler(t, scheduler)
	awaitSignal(t, recorder.protected, "start snapshot")
	if protected := awaitSignal(t, recorder.protected, "reconcile"); len(protected) != 0 {
		t.Fatalf("rejected occurrence stayed protected: %+v", protected)
	}
}

func TestScheduler_DifferentJobsRunConcurrently(t *testing.T) {
	due := time.Now().Add(30 * time.Millisecond)
	recorder := newSnapshotRecorder([]ScheduledOccurrence{{JobID: "a", NextRunAt: due}, {JobID: "b", NextRunAt: due}})
	started := make(chan string, 2)
	release := make(chan struct{})
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			return testClaim(time.Now().Add(time.Hour)), nil
		},
		Execute: func(context.Context, Claim) {
			started <- "run"
			<-release
		},
	})
	startScheduler(t, scheduler)
	awaitSignal(t, started, "first run")
	awaitSignal(t, started, "second run while the first is still running")
	close(release)
}

func TestScheduler_CloseCancelsAndWaitsForActiveRun(t *testing.T) {
	recorder := newSnapshotRecorder(occurrence("job", time.Now().Add(30*time.Millisecond)))
	started := make(chan struct{})
	stopped := make(chan struct{})
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: recorder.snapshot,
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			return testClaim(time.Now().Add(time.Hour)), nil
		},
		Execute: func(ctx context.Context, _ Claim) {
			close(started)
			<-ctx.Done()
			close(stopped)
		},
	})
	startScheduler(t, scheduler)
	awaitSignal(t, started, "run")
	scheduler.Close()
	select {
	case <-stopped:
	default:
		t.Fatal("Close returned before the active run stopped")
	}
	scheduler.Close() // idempotent
}

func TestScheduler_CloseWaitsForBlockedReconcile(t *testing.T) {
	var snapshots atomic.Int32
	blocked := make(chan struct{})
	stopped := make(chan struct{})
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(ctx context.Context, _ []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			if snapshots.Add(1) == 1 {
				return nil, nil
			}
			close(blocked)
			<-ctx.Done()
			close(stopped)
			return nil, ctx.Err()
		},
		Claim:   func(context.Context, string, time.Time) (Claim, error) { return Claim{}, nil },
		Execute: func(context.Context, Claim) {},
	})
	startScheduler(t, scheduler)
	scheduler.Refresh()
	awaitSignal(t, blocked, "blocked reconcile")
	scheduler.Close()
	select {
	case <-stopped:
	default:
		t.Fatal("Close returned before the blocked reconcile stopped")
	}
}

func TestScheduler_StartFailureReturnsSnapshotError(t *testing.T) {
	want := context.DeadlineExceeded
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error) { return nil, want },
		Claim:    func(context.Context, string, time.Time) (Claim, error) { return Claim{}, nil },
		Execute:  func(context.Context, Claim) {},
	})
	if err := scheduler.Start(); err != want {
		t.Fatalf("Start error = %v, want %v", err, want)
	}
}

func TestNewScheduler_RequiresCallbacks(t *testing.T) {
	if _, err := NewScheduler(SchedulerOptions{}); err == nil {
		t.Fatal("expected an error for missing callbacks")
	}
}
