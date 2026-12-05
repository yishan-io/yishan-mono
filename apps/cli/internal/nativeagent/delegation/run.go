package delegation

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

// activeRun is one run the Runner holds, from Start until it is recorded.
type activeRun struct {
	req   Request
	role  role.Role
	start Start

	parentCWD      string
	parentModel    session.ModelRef
	parentThinking string

	// ctx bounds the run; cancel carries a stopCause.
	ctx    context.Context
	cancel context.CancelCauseFunc

	// out and usage are written by the run's goroutine only.
	out   outcome
	usage *Usage

	done   chan struct{} // closed once result is set
	result Result
}

// stopCause is why a run's context ended.
type stopCause struct {
	cause Cause
	// limit says which limit ended it, for CauseTimeout.
	limit string
}

func (c stopCause) Error() string { return "ys delegation: run stopped: " + string(c.cause) }

// stop cancels the run; the first cause wins.
func (run *activeRun) stop(cause stopCause) { run.cancel(cause) }

// causeOf is why ctx ended: the stopCause it was cancelled with, else a stop
// by the user.
func causeOf(ctx context.Context) stopCause {
	var cause stopCause
	if errors.As(context.Cause(ctx), &cause) {
		return cause
	}
	return stopCause{cause: CauseUser}
}

// stoppedOutcome is the outcome of a run whose context ended.
func stoppedOutcome(ctx context.Context) outcome {
	stopped := causeOf(ctx)
	return outcome{stopped: stopped.cause, limit: stopped.limit}
}

func (run *activeRun) dir() string {
	if run.req.Dir != "" {
		return run.req.Dir
	}
	return run.req.CWD
}

// execute runs one run to its end. It returns within the child's stop grace
// of the run being stopped.
func (r *Runner) execute(run *activeRun) {
	defer r.finish(run)
	slot := r.deps.Scheduler.Request(run.role.EffectiveAccess(), run.dir())
	defer slot.Release()
	if !slot.Granted() {
		r.notify(run, StatusQueued, nil)
	}
	if err := slot.Wait(run.ctx); err != nil {
		run.out = stoppedOutcome(run.ctx)
		return
	}
	child, err := r.open(run, slot)
	switch {
	case err != nil && run.ctx.Err() != nil:
		run.out = stoppedOutcome(run.ctx) // stopped while the child was opening
		return
	case err != nil:
		run.out = outcome{err: fmt.Errorf("open the subagent session: %w", err)}
		return
	}
	r.notify(run, StatusRunning, nil)
	run.out, run.usage = drive(run, child)
}

// open opens the child session and links it to its parent.
func (r *Runner) open(run *activeRun, slot *Slot) (*session.Session, error) {
	var port *yieldingPort
	if run.req.UI != nil {
		port = &yieldingPort{inner: run.req.UI, slot: slot}
	}
	child, err := r.deps.Sessions.OpenChild(run.ctx, childOptions(run, port), run.start)
	if err != nil {
		return nil, err
	}
	link := ParentLink{
		ParentSessionID: run.req.Parent.ID(), ParentCWD: run.parentCWD, RunID: run.start.RunID,
		Role: run.role.Name, Placement: run.start.Placement, Relation: run.start.Relation,
	}
	if err := RecordParent(child, link); err != nil {
		child.Stop()
		return nil, err
	}
	return child, nil
}

// drive sends the task, waits for the child to settle within the role's
// limits, and closes the child. It catches the child's last reply from its
// events, since a failed reply may not stay in its history.
func drive(run *activeRun, child *session.Session) (outcome, *Usage) {
	ctx, cancel := run.limited()
	defer cancel()
	watch := watchReplies(run, child)
	before := child.Stats()
	_, err := child.Prompt(ctx, run.req.Prompt, session.PromptOptions{})
	if err == nil {
		// Not WaitForIdle: a turn just accepted may not be running yet.
		select {
		case <-watch.settled:
		case <-ctx.Done():
			err = ctx.Err()
		}
	}
	watch.stop()
	usage := usageBetween(before, child.Stats())
	out := outcome{err: err}
	if ctx.Err() != nil {
		out = stoppedOutcome(ctx)
	}
	out.final = watch.last()
	out.forced = child.Stop().Forced
	return out, usage
}

// limited bounds the run's context by the role's time limit.
func (run *activeRun) limited() (context.Context, context.CancelFunc) {
	if run.role.Timeout <= 0 {
		return context.WithCancel(run.ctx)
	}
	limit := fmt.Sprintf("The subagent ran past its time limit (%s).", run.role.Timeout)
	return context.WithTimeoutCause(run.ctx, run.role.Timeout, stopCause{cause: CauseTimeout, limit: limit})
}

// replyWatch records the child's last assistant message, stops the run once
// it used up the role's turns, and closes settled when the child's run ends.
type replyWatch struct {
	mu          sync.Mutex
	final       *conversation.Message
	turns       int
	settled     chan struct{}
	settleOnce  sync.Once
	unsubscribe func()
}

func watchReplies(run *activeRun, child *session.Session) *replyWatch {
	watch := &replyWatch{settled: make(chan struct{})}
	maxTurns := run.role.MaxTurns
	watch.unsubscribe = child.Subscribe(func(event conversation.Event) {
		watch.mu.Lock()
		defer watch.mu.Unlock()
		switch event := event.(type) {
		case conversation.EventMessageEnd:
			if event.Message.Role == conversation.RoleAssistant {
				message := event.Message
				watch.final = &message
			}
		case conversation.EventAgentSettled:
			watch.settleOnce.Do(func() { close(watch.settled) })
		case conversation.EventTurnEnd:
			watch.turns++
			if maxTurns > 0 && watch.turns >= maxTurns {
				limit := fmt.Sprintf("The subagent reached its limit of %d turns.", maxTurns)
				run.stop(stopCause{cause: CauseTimeout, limit: limit})
			}
		}
	})
	return watch
}

func (w *replyWatch) stop() { w.unsubscribe() }

func (w *replyWatch) last() *conversation.Message {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.final
}

func usageBetween(before, after session.Stats) *Usage {
	return &Usage{
		Input: after.Input - before.Input, Output: after.Output - before.Output,
		CacheRead: after.CacheRead - before.CacheRead, CacheWrite: after.CacheWrite - before.CacheWrite,
		TotalTokens: after.TotalTokens - before.TotalTokens, CostUSD: after.CostUSD - before.CostUSD,
	}
}

// finish records the run's end in the parent's transcript, then lets it go:
// the record is written before anyone acts on the result.
func (r *Runner) finish(run *activeRun) {
	result := judge(run.start.RunID, run.out)
	result.Usage = run.usage
	if err := RecordFinish(run.req.Parent, result.Finish); err != nil {
		log.Warn().Err(err).Str("runId", run.start.RunID).Msg("ys delegation: could not record the run's end")
	}
	run.result = result
	r.unregister(run)
	r.notify(run, result.Status, &result)
	run.cancel(nil) // release the context's resources
	close(run.done)
}
