package extract

import (
	"context"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// DefaultDelay is how long a conversation stays quiet before it is read:
	// one extraction covers several turns instead of one per turn.
	DefaultDelay = 3 * time.Minute
	// jobTimeout bounds one job, model calls included; the curation makes
	// several calls and has longer.
	jobTimeout      = 5 * time.Minute
	curationTimeout = 30 * time.Minute
	// queueSize bounds the jobs waiting for the worker; a job that does not
	// fit is dropped and its text read with the source's next job.
	queueSize = 64
)

// Deps are what the runner reads from and writes to.
type Deps struct {
	Memory    Memory
	Completer Completer
	Marks     Marks
	// Ys reads ys sessions; without it ys jobs are skipped.
	Ys YsTranscripts
	// Workspaces resolves a ys session's project; without it ys jobs only
	// see the user scope.
	Workspaces Workspaces
	// HomeDir is the user's home, under which Claude transcripts live.
	HomeDir string
	// Curation, when set, runs the curation every CurationInterval
	// (DefaultCurationInterval when zero).
	Curation         Curation
	CurationInterval time.Duration
	// Delay overrides DefaultDelay.
	Delay time.Duration
	Now   func() time.Time
}

// Runner reads sources one job at a time, in the background. Jobs for the same
// source wait until it has been quiet for the delay.
type Runner struct {
	deps  Deps
	queue chan Job

	mu      sync.Mutex
	timers  map[string]*time.Timer
	stopped bool

	cancel context.CancelFunc
	done   chan struct{}
}

// NewRunner returns a runner; Start begins its work.
func NewRunner(deps Deps) *Runner {
	if deps.Delay <= 0 {
		deps.Delay = DefaultDelay
	}
	if deps.CurationInterval <= 0 {
		deps.CurationInterval = DefaultCurationInterval
	}
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Runner{deps: deps, queue: make(chan Job, queueSize), timers: map[string]*time.Timer{}}
}

// Start runs the worker until Stop.
func (r *Runner) Start() {
	ctx, cancel := context.WithCancel(context.Background())
	r.cancel, r.done = cancel, make(chan struct{})
	go r.work(ctx)
	if r.deps.Curation != nil {
		r.scheduleCuration(curationStartDelay)
	}
}

// scheduleCuration queues the curation after delay; after each run it is
// queued again for the interval.
func (r *Runner) scheduleCuration(delay time.Duration) {
	r.after(Job{Source: SourceCurate}, delay)
}

// Stop drops the waiting jobs and waits for the running one to end.
func (r *Runner) Stop() {
	r.mu.Lock()
	r.stopped = true
	for key, timer := range r.timers {
		timer.Stop()
		delete(r.timers, key)
	}
	r.mu.Unlock()
	if r.cancel != nil {
		r.cancel()
		<-r.done
	}
}

// Schedule queues job once its source has been quiet for the delay; a newer
// job for the same source replaces it and restarts the wait.
func (r *Runner) Schedule(job Job) { r.after(job, r.deps.Delay) }

// Now queues job at once, replacing a waiting job for the same source.
func (r *Runner) Now(job Job) { r.after(job, 0) }

func (r *Runner) after(job Job, delay time.Duration) {
	key := job.Source + ":" + job.Key
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopped {
		return
	}
	if timer, ok := r.timers[key]; ok {
		timer.Stop()
	}
	r.timers[key] = time.AfterFunc(delay, func() { r.enqueue(key, job) })
}

func (r *Runner) enqueue(key string, job Job) {
	r.mu.Lock()
	delete(r.timers, key)
	stopped := r.stopped
	r.mu.Unlock()
	if stopped {
		return
	}
	select {
	case r.queue <- job:
	default:
		log.Warn().Str("source", key).Msg("memory extraction queue is full; the job waits for the next one")
	}
}

func (r *Runner) work(ctx context.Context) {
	defer close(r.done)
	for {
		select {
		case <-ctx.Done():
			return
		case job := <-r.queue:
			timeout := jobTimeout
			if job.Source == SourceCurate {
				timeout = curationTimeout
			}
			jobCtx, cancel := context.WithTimeout(ctx, timeout)
			if err := r.run(jobCtx, job); err != nil {
				log.Warn().Err(err).Str("source", job.Source).Str("key", job.Key).Msg("memory extraction failed")
			}
			cancel()
			if job.Source == SourceCurate {
				r.scheduleCuration(r.deps.CurationInterval)
			}
		}
	}
}
