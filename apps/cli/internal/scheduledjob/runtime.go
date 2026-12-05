package scheduledjob

import (
	"context"
	"sync"

	"yishan/apps/cli/internal/rpc"

	"github.com/rs/zerolog/log"
)

// Runtime owns the scheduler and background runs for one daemon lifetime.
type Runtime struct {
	service   *Service
	scheduler *Scheduler
	ctx       context.Context
	cancel    context.CancelFunc

	mu        sync.Mutex
	runs      sync.WaitGroup
	closeOnce sync.Once
}

func NewRuntime(deps Deps) (*Runtime, error) {
	ctx, cancel := context.WithCancel(context.Background())
	r := &Runtime{ctx: ctx, cancel: cancel}
	deps.ScheduleChanged, deps.LaunchRun = r.requestRefresh, r.launchRun
	r.service = NewService(deps)
	scheduler, err := NewScheduler(SchedulerOptions{
		Snapshot: r.service.Snapshot, Claim: r.service.ClaimOccurrence, Execute: r.service.Execute,
	})
	if err != nil {
		cancel()
		return nil, err
	}
	r.scheduler = scheduler
	return r, nil
}

// Service is the scheduled job service the runtime drives.
func (r *Runtime) Service() *Service { return r.service }

// Register binds the scheduled job methods. A nil runtime registers them for
// contract generation.
func (r *Runtime) Register(router *rpc.Router) {
	var service *Service
	if r != nil {
		service = r.service
	}
	service.Register(router)
}

// Start fails unfinished runs from a previous process and arms the scheduler.
func (r *Runtime) Start() error {
	if err := r.service.Recover(r.ctx); err != nil {
		log.Warn().Err(err).Msg("recover interrupted scheduled job runs")
	}
	return r.scheduler.Start()
}

func (r *Runtime) requestRefresh() { r.scheduler.Refresh() }

func (r *Runtime) launchRun(claim Claim) {
	if !r.beginWork() {
		return
	}
	go func() {
		defer r.runs.Done()
		r.service.Execute(r.ctx, claim)
	}()
}

// beginWork prevents new workers from registering once shutdown begins.
func (r *Runtime) beginWork() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ctx.Err() != nil {
		return false
	}
	r.runs.Add(1)
	return true
}

// Close cancels the scheduler and waits for in-flight runs to record results.
func (r *Runtime) Close() {
	r.closeOnce.Do(func() {
		r.mu.Lock()
		r.cancel()
		r.mu.Unlock()
		r.scheduler.Close()
		r.runs.Wait()
	})
}
