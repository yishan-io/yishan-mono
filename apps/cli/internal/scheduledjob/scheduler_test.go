package scheduledjob

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestScheduler_ProtectsArmedAndClaimingOccurrences(t *testing.T) {
	now := time.Now()
	due := now.Add(time.Hour)
	claimStarted := make(chan struct{})
	releaseClaim := make(chan struct{})
	executeStarted := make(chan struct{})
	var snapshots [][]ScheduledOccurrence
	var snapshotMu sync.Mutex

	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(_ context.Context, protected []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			snapshotMu.Lock()
			snapshots = append(snapshots, append([]ScheduledOccurrence(nil), protected...))
			snapshotMu.Unlock()
			return []ScheduledOccurrence{{JobID: "job", NextRunAt: due}}, nil
		},
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			close(claimStarted)
			<-releaseClaim
			return testClaim(due.Add(time.Minute)), nil
		},
		Execute: func(_ context.Context, claim Claim) {
			assertClaimPayload(t, claim)
			close(executeStarted)
		},
		Now: func() time.Time { return now },
	})
	defer scheduler.Close()
	startScheduler(t, scheduler)
	refreshScheduler(t, scheduler)
	assertProtectedJob(t, snapshots, "job", due)

	scheduler.handleDue("job", due)
	<-claimStarted
	assertClaimingJob(t, scheduler, "job", due)
	close(releaseClaim)
	<-executeStarted
	assertProtectedJob(t, [][]ScheduledOccurrence{scheduler.protectedJobs()}, "job", due.Add(time.Minute))
}

func TestScheduler_CloseWaitsForActiveExecutor(t *testing.T) {
	due := time.Now().Add(time.Hour)
	executeStarted := make(chan struct{})
	executeStopped := make(chan struct{})
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error) { return nil, nil },
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			return testClaim(due.Add(time.Hour)), nil
		},
		Execute: func(ctx context.Context, _ Claim) {
			close(executeStarted)
			<-ctx.Done()
			close(executeStopped)
		},
	})
	t.Cleanup(scheduler.Close)

	armTestTimer(scheduler, "job", due)
	scheduler.handleDue("job", due)
	<-executeStarted
	scheduler.Close()
	select {
	case <-executeStopped:
	default:
		t.Fatal("Close returned before the active executor stopped")
	}
}

func TestScheduler_CloseWaitsForBlockedReconcile(t *testing.T) {
	reconcileStarted := make(chan struct{})
	reconcileStopped := make(chan struct{})
	var snapshots atomic.Int32
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(ctx context.Context, _ []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			if snapshots.Add(1) == 1 {
				return nil, nil
			}
			close(reconcileStarted)
			<-ctx.Done()
			close(reconcileStopped)
			return nil, ctx.Err()
		},
		Claim:   unexpectedClaim(t),
		Execute: unexpectedExecute(t),
	})
	t.Cleanup(scheduler.Close)
	startScheduler(t, scheduler)
	scheduler.requestReconcile()
	<-reconcileStarted
	scheduler.Close()
	select {
	case <-reconcileStopped:
	default:
		t.Fatal("Close returned before the blocked reconcile stopped")
	}
}

func TestScheduler_CloseWaitsForDirectRefresh(t *testing.T) {
	snapshotStarted := make(chan struct{})
	releaseSnapshot := make(chan struct{})
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			close(snapshotStarted)
			<-releaseSnapshot
			return nil, nil
		},
		Claim:   unexpectedClaim(t),
		Execute: unexpectedExecute(t),
	})
	t.Cleanup(func() {
		select {
		case <-releaseSnapshot:
		default:
			close(releaseSnapshot)
		}
		scheduler.Close()
	})

	refreshDone := make(chan error, 1)
	go func() { refreshDone <- scheduler.Refresh() }()
	<-snapshotStarted
	closeDone := make(chan struct{})
	go func() {
		scheduler.Close()
		close(closeDone)
	}()
	select {
	case <-closeDone:
		t.Fatal("Close returned before the direct refresh callback stopped")
	case <-time.After(30 * time.Millisecond):
	}
	close(releaseSnapshot)
	<-refreshDone
	select {
	case <-closeDone:
	case <-time.After(time.Second):
		t.Fatal("Close did not return after the direct refresh callback stopped")
	}
}

func TestScheduler_RunningJobUnprotectsNextDueAndReconciles(t *testing.T) {
	scheduler, firstDue, secondDue, nextFutureDue,
		executeStarted, releaseExecute, reconciled, claimCalls := newRunningJobScheduler(t)
	defer scheduler.Close()
	defer close(releaseExecute)
	startScheduler(t, scheduler)

	scheduler.handleDue("job", firstDue)
	<-executeStarted
	scheduler.handleDue("job", secondDue)
	assertUnprotectedReconcile(t, reconciled)
	waitForProtectedJob(t, scheduler, "job", nextFutureDue)
	assertClaimedJob(t, claimCalls, "job")
	assertNoClaim(t, claimCalls)
}

func newRunningJobScheduler(
	t *testing.T,
) (
	*Scheduler,
	time.Time, time.Time, time.Time,
	chan struct{}, chan struct{}, chan []ScheduledOccurrence, chan string,
) {
	t.Helper()
	now := time.Now()
	firstDue := now.Add(time.Hour)
	secondDue := firstDue.Add(time.Minute)
	nextFutureDue := secondDue.Add(time.Minute)
	executeStarted := make(chan struct{})
	releaseExecute := make(chan struct{})
	reconciled := make(chan []ScheduledOccurrence, 1)
	claimCalls := make(chan string, 2)
	snapshotCalls := 0
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(_ context.Context, protected []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			snapshotCalls++
			if snapshotCalls == 1 {
				return []ScheduledOccurrence{{JobID: "job", NextRunAt: firstDue}}, nil
			}
			reconciled <- append([]ScheduledOccurrence(nil), protected...)
			return []ScheduledOccurrence{{JobID: "job", NextRunAt: nextFutureDue}}, nil
		},
		Claim: func(_ context.Context, _ string, due time.Time) (Claim, error) {
			if !due.Equal(firstDue) {
				t.Errorf("claimed due = %s, want %s", due, firstDue)
			}
			claimCalls <- "job"
			return testClaim(secondDue), nil
		},
		Execute: func(context.Context, Claim) {
			close(executeStarted)
			<-releaseExecute
		},
		MaxConcurrent: 2,
		Now:           func() time.Time { return now },
	})
	return scheduler, firstDue, secondDue, nextFutureDue, executeStarted, releaseExecute, reconciled, claimCalls
}

func TestScheduler_StartSkipsExpiredOccurrences(t *testing.T) {
	now := time.Now()
	executed := make(chan struct{}, 1)
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			return []ScheduledOccurrence{{JobID: "job", NextRunAt: now.Add(-time.Minute)}}, nil
		},
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			t.Fatal("Claim must not run for an expired startup occurrence")
			return Claim{}, nil
		},
		Execute: func(context.Context, Claim) { executed <- struct{}{} },
		Now:     func() time.Time { return now },
	})
	defer scheduler.Close()
	startScheduler(t, scheduler)
	assertNotExecuted(t, executed)
	if len(scheduler.protectedJobs()) != 0 {
		t.Fatal("expired startup occurrence remained protected")
	}
}

func assertUnprotectedReconcile(t *testing.T, reconciled <-chan []ScheduledOccurrence) {
	t.Helper()
	select {
	case protected := <-reconciled:
		if len(protected) != 0 {
			t.Fatalf("overloaded occurrence remained protected: %+v", protected)
		}
	case <-time.After(time.Second):
		t.Fatal("overload did not request reconciliation")
	}
}

func waitForProtectedJob(t *testing.T, scheduler *Scheduler, wantID string, wantDue time.Time) {
	t.Helper()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		for _, job := range scheduler.protectedJobs() {
			if job.JobID == wantID && job.NextRunAt.Equal(wantDue) {
				return
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("scheduler did not arm %q at %s", wantID, wantDue)
}

func assertNotExecuted(t *testing.T, executed <-chan struct{}) {
	t.Helper()
	select {
	case <-executed:
		t.Fatal("expired occurrence executed")
	case <-time.After(30 * time.Millisecond):
	}
}

func unexpectedClaim(t *testing.T) SchedulerClaim {
	t.Helper()
	return func(context.Context, string, time.Time) (Claim, error) {
		t.Error("Claim must not run")
		return Claim{}, nil
	}
}

func unexpectedExecute(t *testing.T) SchedulerExecute {
	t.Helper()
	return func(context.Context, Claim) { t.Error("Execute must not run") }
}

func testClaim(nextRunAt time.Time) Claim {
	return Claim{
		RunID: "run", ScheduledFor: nextRunAt.Add(-time.Minute), AgentKind: "claude",
		Prompt: "prompt", Model: "model", ProjectPath: "/project", NextRunAt: nextRunAt,
	}
}

func assertClaimedJob(t *testing.T, claimCalls <-chan string, want string) {
	t.Helper()
	select {
	case got := <-claimCalls:
		if got != want {
			t.Fatalf("claim = %q, want %q", got, want)
		}
	case <-time.After(time.Second):
		t.Fatal("claim did not start")
	}
}

func assertClaimPayload(t *testing.T, claim Claim) {
	t.Helper()
	if claim.RunID != "run" || claim.AgentKind != "claude" || claim.Prompt != "prompt" || claim.Model != "model" ||
		claim.ProjectPath != "/project" {
		t.Fatalf("unexpected claim payload: %+v", claim)
	}
	if !claim.ScheduledFor.Equal(claim.NextRunAt.Add(-time.Minute)) {
		t.Fatalf("scheduled for = %s, next run = %s", claim.ScheduledFor, claim.NextRunAt)
	}
}

func refreshScheduler(t *testing.T, scheduler *Scheduler) {
	t.Helper()
	if err := scheduler.Refresh(); err != nil {
		t.Fatalf("Refresh: %v", err)
	}
}

func startScheduler(t *testing.T, scheduler *Scheduler) {
	t.Helper()
	if err := scheduler.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
}

func newScheduler(t *testing.T, options SchedulerOptions) *Scheduler {
	t.Helper()
	scheduler, err := NewScheduler(options)
	if err != nil {
		t.Fatalf("NewScheduler: %v", err)
	}
	return scheduler
}

func armTestTimer(scheduler *Scheduler, jobID string, due time.Time) {
	scheduler.mu.Lock()
	scheduler.armed[jobID] = due
	scheduler.mu.Unlock()
}

func assertClaimingJob(t *testing.T, scheduler *Scheduler, wantID string, wantDue time.Time) {
	t.Helper()
	for _, job := range scheduler.protectedJobs() {
		if job.JobID == wantID && job.NextRunAt.Equal(wantDue) {
			return
		}
	}
	t.Fatalf("protected jobs did not include claiming %q at %s", wantID, wantDue)
}

func assertProtectedJob(t *testing.T, snapshots [][]ScheduledOccurrence, wantID string, wantDue time.Time) {
	t.Helper()
	for _, snapshot := range snapshots {
		for _, job := range snapshot {
			if job.JobID == wantID && job.NextRunAt.Equal(wantDue) {
				return
			}
		}
	}
	t.Fatalf("snapshots did not include %q at %s", wantID, wantDue)
}

func TestScheduler_BoundsSimultaneousDueJobsAndRearmsFutureOccurrence(t *testing.T) {
	const maxConcurrent = 2
	due := time.Now().Add(30 * time.Millisecond)
	nextDue := due.Add(time.Hour)
	scheduler, executeStarted, executeStopped, reconciled, active, maximumActive := newBurstScheduler(
		t,
		due,
		nextDue,
		maxConcurrent,
	)
	t.Cleanup(scheduler.Close)
	startScheduler(t, scheduler)

	waitForClaims(t, executeStarted, maxConcurrent)
	overflowJobID := assertOverflowReconciled(t, reconciled)
	waitForProtectedJob(t, scheduler, overflowJobID, nextDue)
	if got := maximumActive.Load(); got > maxConcurrent {
		t.Fatalf("active executions = %d, limit = %d", got, maxConcurrent)
	}

	scheduler.Close()
	waitForClaims(t, executeStopped, maxConcurrent)
	if got := active.Load(); got != 0 {
		t.Fatalf("active executions after Close = %d, want 0", got)
	}
}

func newBurstScheduler(
	t *testing.T,
	due, nextDue time.Time,
	maxConcurrent int,
) (*Scheduler, chan struct{}, chan struct{}, chan []ScheduledOccurrence, *atomic.Int32, *atomic.Int32) {
	t.Helper()
	const jobCount = 24
	executeStarted := make(chan struct{}, jobCount)
	executeStopped := make(chan struct{}, jobCount)
	reconciled := make(chan []ScheduledOccurrence, 1)
	jobs := scheduledJobs(jobCount, due)
	var snapshotCalls atomic.Int32
	var active atomic.Int32
	var maximumActive atomic.Int32
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(_ context.Context, protected []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			if snapshotCalls.Add(1) == 1 {
				return jobs, nil
			}
			select {
			case reconciled <- append([]ScheduledOccurrence(nil), protected...):
			default:
			}
			return scheduledJobs(jobCount, nextDue), nil
		},
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			return testClaim(nextDue), nil
		},
		Execute: func(ctx context.Context, _ Claim) {
			currentActive := active.Add(1)
			recordMaximum(&maximumActive, currentActive)
			executeStarted <- struct{}{}
			<-ctx.Done()
			active.Add(-1)
			executeStopped <- struct{}{}
		},
		MaxConcurrent: maxConcurrent,
	})
	return scheduler, executeStarted, executeStopped, reconciled, &active, &maximumActive
}

func recordMaximum(maximum *atomic.Int32, candidate int32) {
	for current := maximum.Load(); candidate > current; current = maximum.Load() {
		if maximum.CompareAndSwap(current, candidate) {
			return
		}
	}
}

func assertOverflowReconciled(t *testing.T, reconciled <-chan []ScheduledOccurrence) string {
	t.Helper()
	select {
	case protected := <-reconciled:
		for index := range 24 {
			jobID := fmt.Sprintf("job-%d", index)
			if !containsJob(protected, jobID) {
				return jobID
			}
		}
		t.Fatal("reconciliation protected every burst occurrence")
	case <-time.After(time.Second):
		t.Fatal("overflow did not request reconciliation")
	}
	return ""
}

func containsJob(jobs []ScheduledOccurrence, wantID string) bool {
	for _, job := range jobs {
		if job.JobID == wantID {
			return true
		}
	}
	return false
}

func scheduledJobs(count int, due time.Time) []ScheduledOccurrence {
	jobs := make([]ScheduledOccurrence, count)
	for index := range jobs {
		jobs[index] = ScheduledOccurrence{JobID: fmt.Sprintf("job-%d", index), NextRunAt: due}
	}
	return jobs
}

func TestScheduler_SkipsOccurrencesOlderThanDueCutoff(t *testing.T) {
	now := time.Now()
	due := now.Add(-schedulerDueCutoff - time.Second)
	nextDue := now.Add(time.Hour)
	claimCalls := make(chan struct{}, 1)
	scheduler := newScheduler(t, SchedulerOptions{
		Snapshot: func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error) {
			return []ScheduledOccurrence{{JobID: "job", NextRunAt: nextDue}}, nil
		},
		Claim: func(context.Context, string, time.Time) (Claim, error) {
			claimCalls <- struct{}{}
			return Claim{}, nil
		},
		Execute: unexpectedExecute(t),
		Now:     func() time.Time { return now },
	})
	defer scheduler.Close()
	armTestTimer(scheduler, "job", due)
	scheduler.handleDue("job", due)
	waitForProtectedJob(t, scheduler, "job", nextDue)
	select {
	case <-claimCalls:
		t.Fatal("stale occurrence was claimed")
	case <-time.After(30 * time.Millisecond):
	}
}

func waitForClaims(t *testing.T, claims <-chan struct{}, want int) {
	t.Helper()
	for range want {
		select {
		case <-claims:
		case <-time.After(time.Second):
			t.Fatalf("claims did not reach %d", want)
		}
	}
}

func assertNoClaim(t *testing.T, claimCalls <-chan string) {
	t.Helper()
	select {
	case got := <-claimCalls:
		t.Fatalf("unexpected claim: %q", got)
	case <-time.After(30 * time.Millisecond):
	}
}
