package scheduledjob

import (
	"context"
	"errors"
	"sync"
	"time"
)

const (
	schedulerDueCutoff         = time.Minute
	schedulerReconcileInterval = time.Hour
)

var errSchedulerCallbacks = errors.New("scheduler requires reconcile, claim, and execute callbacks")

// SchedulerSnapshot reconciles the authoritative schedule while protecting local occurrences.
type SchedulerSnapshot func(context.Context, []ScheduledOccurrence) ([]ScheduledOccurrence, error)

// SchedulerClaim atomically claims the expected occurrence and returns its next occurrence and run payload.
type SchedulerClaim func(context.Context, string, time.Time) (Claim, error)

// SchedulerExecute performs the potentially long-running claimed work.
type SchedulerExecute func(context.Context, Claim)

// SchedulerOptions configures the lifecycle-bound scheduler.
type SchedulerOptions struct {
	Snapshot          SchedulerSnapshot
	Claim             SchedulerClaim
	Execute           SchedulerExecute
	MaxConcurrent     int
	Now               func() time.Time
	ReconcileInterval time.Duration
}

// Scheduler owns future-only timers for the current daemon lifetime.
type Scheduler struct {
	ctx               context.Context
	cancel            context.CancelFunc
	snapshot          SchedulerSnapshot
	claim             SchedulerClaim
	execute           SchedulerExecute
	now               func() time.Time
	reconcileInterval time.Duration
	dueJobs           chan ScheduledOccurrence
	scheduleChanged   chan struct{}

	mu                sync.Mutex
	api               sync.Mutex
	start             sync.Mutex
	closed            bool
	started           bool
	armed             map[string]time.Time
	claiming          map[string]ScheduledOccurrence
	running           map[string]bool
	reconcileRequests chan struct{}
	reconcileStarted  chan struct{}
	closeOnce         sync.Once
	workers           sync.WaitGroup
}

// NewScheduler constructs a scheduler without starting reconciliation.
func NewScheduler(options SchedulerOptions) (*Scheduler, error) {
	if options.Snapshot == nil || options.Claim == nil || options.Execute == nil {
		return nil, errSchedulerCallbacks
	}
	if options.MaxConcurrent < 1 {
		options.MaxConcurrent = 1
	}
	if options.Now == nil {
		options.Now = time.Now
	}
	if options.ReconcileInterval <= 0 {
		options.ReconcileInterval = schedulerReconcileInterval
	}
	ctx, cancel := context.WithCancel(context.Background())
	scheduler := &Scheduler{
		ctx:               ctx,
		cancel:            cancel,
		snapshot:          options.Snapshot,
		claim:             options.Claim,
		execute:           options.Execute,
		now:               options.Now,
		reconcileInterval: options.ReconcileInterval,
		dueJobs:           make(chan ScheduledOccurrence, options.MaxConcurrent),
		scheduleChanged:   make(chan struct{}, 1),
		armed:             make(map[string]time.Time),
		claiming:          make(map[string]ScheduledOccurrence),
		running: make(
			map[string]bool,
		),
		reconcileRequests: make(chan struct{}, 1),
		reconcileStarted:  make(chan struct{}),
	}
	scheduler.workers.Add(options.MaxConcurrent + 3)
	go scheduler.reconcileRequestsLoop()
	go scheduler.reconcileLoop()
	go scheduler.dueCoordinator()
	for range options.MaxConcurrent {
		go scheduler.dueWorker()
	}
	return scheduler, nil
}

// Start reconciles the startup snapshot and starts safety reconciliation.
func (s *Scheduler) Start() error {
	s.start.Lock()
	defer s.start.Unlock()
	if s.isStartedOrClosed() {
		return nil
	}
	if err := s.Refresh(); err != nil {
		s.Close()
		return err
	}
	s.mu.Lock()
	if !s.closed {
		s.started = true
		close(s.reconcileStarted)
	}
	s.mu.Unlock()
	return nil
}

func (s *Scheduler) isStartedOrClosed() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.started || s.closed
}

// Refresh reconciles armed and claiming occurrences with the stored schedule.
func (s *Scheduler) Refresh() error {
	s.api.Lock()
	defer s.api.Unlock()
	if s.isClosed() {
		return nil
	}
	jobs, err := s.snapshot(s.ctx, s.protectedJobs())
	if err != nil || s.ctx.Err() != nil {
		return err
	}
	s.applySnapshot(jobs)
	return nil
}

func (s *Scheduler) protectedJobs() []ScheduledOccurrence {
	s.mu.Lock()
	defer s.mu.Unlock()
	jobs := make([]ScheduledOccurrence, 0, len(s.armed)+len(s.claiming))
	for jobID, due := range s.armed {
		jobs = append(jobs, ScheduledOccurrence{JobID: jobID, NextRunAt: due})
	}
	for _, job := range s.claiming {
		jobs = append(jobs, job)
	}
	return jobs
}

func (s *Scheduler) applySnapshot(jobs []ScheduledOccurrence) {
	future := make(map[string]time.Time, len(jobs))
	for _, job := range jobs {
		if job.JobID != "" && job.NextRunAt.After(s.now()) {
			future[job.JobID] = job.NextRunAt
		}
	}
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	for jobID, due := range s.armed {
		if nextDue, exists := future[jobID]; !exists || !nextDue.Equal(due) {
			delete(s.armed, jobID)
		}
	}
	for jobID, due := range future {
		if _, isClaiming := s.claiming[jobID]; !isClaiming {
			s.armDueLocked(jobID, due)
		}
	}
	s.mu.Unlock()
	s.signalScheduleChanged()
}

func (s *Scheduler) armDueLocked(jobID string, due time.Time) {
	if _, exists := s.armed[jobID]; !exists && due.After(s.now()) {
		s.armed[jobID] = due
	}
}

func (s *Scheduler) dueCoordinator() {
	defer s.workers.Done()
	timer := time.NewTimer(time.Hour)
	defer timer.Stop()
	for {
		s.resetDueTimer(timer)
		select {
		case <-s.ctx.Done():
			return
		case <-s.scheduleChanged:
		case <-timer.C:
			s.dispatchDue()
		}
	}
}

func (s *Scheduler) resetDueTimer(timer *time.Timer) {
	if !timer.Stop() {
		select {
		case <-timer.C:
		default:
		}
	}
	delay := time.Hour
	if due, exists := s.nextDue(); exists {
		delay = due.Sub(s.now())
		if delay < 0 {
			delay = 0
		}
	}
	timer.Reset(delay)
}

func (s *Scheduler) nextDue() (time.Time, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var next time.Time
	for _, due := range s.armed {
		if next.IsZero() || due.Before(next) {
			next = due
		}
	}
	return next, !next.IsZero()
}

func (s *Scheduler) dispatchDue() {
	now := s.now()
	for _, job := range s.dueOccurrences(now) {
		s.enqueueDue(job, now)
	}
}

func (s *Scheduler) dueOccurrences(now time.Time) []ScheduledOccurrence {
	s.mu.Lock()
	defer s.mu.Unlock()
	jobs := make([]ScheduledOccurrence, 0)
	for jobID, due := range s.armed {
		if !due.After(now) {
			jobs = append(jobs, ScheduledOccurrence{JobID: jobID, NextRunAt: due})
		}
	}
	return jobs
}

func (s *Scheduler) handleDue(jobID string, due time.Time) {
	s.enqueueDue(ScheduledOccurrence{JobID: jobID, NextRunAt: due}, s.now())
}

func (s *Scheduler) enqueueDue(job ScheduledOccurrence, now time.Time) {
	s.mu.Lock()
	due, exists := s.armed[job.JobID]
	if !exists || !due.Equal(job.NextRunAt) || s.closed {
		s.mu.Unlock()
		return
	}
	delete(s.armed, job.JobID)
	if s.running[job.JobID] || now.Sub(due) > schedulerDueCutoff {
		s.mu.Unlock()
		s.requestReconcile()
		return
	}
	s.claiming[job.JobID] = job
	select {
	case s.dueJobs <- job:
		s.mu.Unlock()
	default:
		delete(s.claiming, job.JobID)
		s.mu.Unlock()
		s.requestReconcile()
	}
}

func (s *Scheduler) signalScheduleChanged() {
	select {
	case s.scheduleChanged <- struct{}{}:
	default:
	}
}

func (s *Scheduler) requestReconcile() {
	select {
	case s.reconcileRequests <- struct{}{}:
	default:
	}
}

func (s *Scheduler) reconcileRequestsLoop() {
	defer s.workers.Done()
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-s.reconcileRequests:
			_ = s.Refresh() // Reconciliation is best-effort; the periodic timer retries it.
		}
	}
}

func (s *Scheduler) reconcileLoop() {
	defer s.workers.Done()
	select {
	case <-s.ctx.Done():
		return
	case <-s.reconcileStarted:
	}
	ticker := time.NewTicker(s.reconcileInterval)
	defer ticker.Stop()
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-ticker.C:
			_ = s.Refresh() // Reconciliation is best-effort; the next interval retries it.
		}
	}
}

func (s *Scheduler) isClosed() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closed
}

// Close cancels all callback contexts and waits for scheduler work to stop. It is idempotent.
func (s *Scheduler) Close() {
	s.closeOnce.Do(s.beginClose)
	s.workers.Wait()
	// Barrier: wait for an in-flight Refresh, which holds api, to return.
	s.api.Lock()
	s.api.Unlock() //nolint:staticcheck // SA2001: intentional empty critical section

}

func (s *Scheduler) beginClose() {
	s.mu.Lock()
	s.closed = true
	clear(s.armed)
	s.mu.Unlock()
	s.cancel()
}
