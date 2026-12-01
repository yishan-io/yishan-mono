package scheduledjob

import (
	"context"
	"errors"
	"sync"
	"time"
)

const (
	// schedulerDueCutoff is how late an occurrence may fire before it is skipped.
	schedulerDueCutoff = time.Minute
	// schedulerReconcileInterval is the safety re-read of the stored schedule.
	schedulerReconcileInterval = time.Hour
)

var errSchedulerCallbacks = errors.New("scheduler requires snapshot, claim, and execute callbacks")

// SchedulerSnapshot reconciles the authoritative schedule while protecting local occurrences.
type SchedulerSnapshot func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error)

// SchedulerClaim atomically claims the expected occurrence and returns its next occurrence and run payload.
type SchedulerClaim func(context.Context, string, time.Time) (Claim, error)

// SchedulerExecute performs the potentially long-running claimed work.
type SchedulerExecute func(context.Context, Claim)

// SchedulerOptions are the callbacks the scheduler drives.
type SchedulerOptions struct {
	Snapshot SchedulerSnapshot
	Claim    SchedulerClaim
	Execute  SchedulerExecute
}

// Scheduler fires each active job at its next occurrence for one daemon lifetime.
//
// One loop goroutine owns the armed occurrences. It sleeps until the earliest
// one, claims it, re-arms the job for the claim's next occurrence, and runs the
// claimed work in its own goroutine. Snapshots and claims run on the loop, so
// they never overlap.
type Scheduler struct {
	ctx      context.Context
	cancel   context.CancelFunc
	snapshot SchedulerSnapshot
	claim    SchedulerClaim
	execute  SchedulerExecute
	now      func() time.Time
	wake     chan struct{}
	wg       sync.WaitGroup

	startMu sync.Mutex
	started bool

	armed map[string]time.Time // owned by the loop goroutine (and Start before it launches)

	mu      sync.Mutex
	running map[string]bool
}

// NewScheduler constructs a scheduler without starting it.
func NewScheduler(options SchedulerOptions) (*Scheduler, error) {
	if options.Snapshot == nil || options.Claim == nil || options.Execute == nil {
		return nil, errSchedulerCallbacks
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Scheduler{
		ctx:      ctx,
		cancel:   cancel,
		snapshot: options.Snapshot,
		claim:    options.Claim,
		execute:  options.Execute,
		now:      time.Now,
		wake:     make(chan struct{}, 1),
		armed:    make(map[string]time.Time),
		running:  make(map[string]bool),
	}, nil
}

// Start reads the stored schedule and starts the scheduling loop.
func (s *Scheduler) Start() error {
	s.startMu.Lock()
	defer s.startMu.Unlock()
	if s.started || s.ctx.Err() != nil {
		return nil
	}
	if err := s.reconcile(); err != nil {
		s.cancel()
		return err
	}
	s.started = true
	s.wg.Add(1)
	go s.loop()
	return nil
}

// Refresh asks the loop to re-read the stored schedule. It never blocks, and
// pending requests coalesce. Reconciliation is best-effort; the periodic
// reconcile retries it.
func (s *Scheduler) Refresh() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

// Close stops the loop, cancels the context passed to callbacks, and waits for
// the loop and every in-flight run to return. It is idempotent.
func (s *Scheduler) Close() {
	s.cancel()
	s.startMu.Lock() // Wait for a concurrent Start so its goroutine is counted.
	defer s.startMu.Unlock()
	s.wg.Wait()
}

func (s *Scheduler) loop() {
	defer s.wg.Done()
	ticker := time.NewTicker(schedulerReconcileInterval)
	defer ticker.Stop()
	for {
		s.dispatchDue()
		timer := time.NewTimer(s.untilNextDue())
		select {
		case <-s.ctx.Done():
			timer.Stop()
			return
		case <-s.wake:
			_ = s.reconcile()
		case <-ticker.C:
			_ = s.reconcile()
		case <-timer.C:
		}
		timer.Stop()
	}
}

func (s *Scheduler) untilNextDue() time.Duration {
	delay := schedulerReconcileInterval
	for _, due := range s.armed {
		delay = min(delay, due.Sub(s.now()))
	}
	return max(delay, 0)
}

// reconcile replaces the armed occurrences with the future ones in the stored
// schedule. Armed occurrences are protected from the store's fast-forward.
func (s *Scheduler) reconcile() error {
	protected := make([]ScheduledOccurrence, 0, len(s.armed))
	for jobID, due := range s.armed {
		protected = append(protected, ScheduledOccurrence{JobID: jobID, NextRunAt: due})
	}
	jobs, err := s.snapshot(s.ctx, protected)
	if err != nil || s.ctx.Err() != nil {
		return err
	}
	clear(s.armed)
	for _, job := range jobs {
		if job.JobID != "" && job.NextRunAt.After(s.now()) {
			s.armed[job.JobID] = job.NextRunAt
		}
	}
	return nil
}

// dispatchDue claims every due occurrence. Occurrences that are too late, or
// whose job is still running, are skipped; reconcile then fast-forwards them.
func (s *Scheduler) dispatchDue() {
	now := s.now()
	needReconcile := false
	for jobID, due := range s.armed {
		if due.After(now) || s.ctx.Err() != nil {
			continue
		}
		delete(s.armed, jobID)
		if now.Sub(due) > schedulerDueCutoff || s.isRunning(jobID) || !s.claimAndLaunch(jobID, due) {
			needReconcile = true
		}
	}
	if needReconcile && s.ctx.Err() == nil {
		_ = s.reconcile()
	}
}

// claimAndLaunch reports whether the claim succeeded. A failed claim is not replayed.
func (s *Scheduler) claimAndLaunch(jobID string, due time.Time) bool {
	claim, err := s.claim(s.ctx, jobID, due)
	if err != nil {
		return false
	}
	if claim.NextRunAt.After(s.now()) {
		s.armed[jobID] = claim.NextRunAt
	}
	s.mu.Lock()
	s.running[jobID] = true
	s.mu.Unlock()
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.execute(s.ctx, claim)
		s.mu.Lock()
		delete(s.running, jobID)
		s.mu.Unlock()
	}()
	return true
}

func (s *Scheduler) isRunning(jobID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.running[jobID]
}
