package eventhub

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

// eventRetention is how long an event no run refers to is kept.
const eventRetention = 30 * 24 * time.Hour

// errorCodeNoAction marks a run whose rule names an action this daemon lacks.
const errorCodeNoAction = "ACTION_UNAVAILABLE"

// FilterFunc reports whether the filters of rule let event through. It runs
// inside the ingest transaction, so it must only look at its arguments.
type FilterFunc func(rule Rule, event Event) (bool, error)

// Activity is what a rule did for an event's subject before the event.
type Activity struct {
	// Busy reports a pending or running run.
	Busy bool
	// ShortRuns and LongRuns count the runs of the event's source created
	// within the loop guard's windows; skipped runs are not counted.
	ShortRuns, LongRuns int
}

// Planner decides which matched rules get a run, and builds it.
type Planner struct {
	// Matches applies a rule's filters; a rule it refuses gets no run.
	Matches func(rule Rule) bool
	// ShortSince and LongSince start the windows Activity counts runs in.
	ShortSince, LongSince time.Time
	// Plan builds the run of a rule.
	Plan func(rule Rule, activity Activity) Run
}

// Store persists events, rules and runs.
type Store interface {
	// Ingest stores event unless its dedupe key is known, then, in the same
	// transaction, inserts the run planner builds for each matched rule. It
	// reports false for a known event.
	Ingest(ctx context.Context, event Event, planner Planner) (bool, []Run, error)
	GetRule(ctx context.Context, ruleID string) (Rule, error)
	StartRun(ctx context.Context, runID string, at time.Time) (bool, error)
	CompleteRun(ctx context.Context, runID string, result Result, at time.Time) error
	InterruptUnfinishedRuns(ctx context.Context, nodeID string, at time.Time) error
	PruneEvents(ctx context.Context, before time.Time) error
}

// Action does the work of a run. It stops when ctx ends.
type Action interface {
	Run(ctx context.Context, rule Rule, run Run) Result
}

// Deps are the hub's dependencies.
type Deps struct {
	Store Store
	// Actions maps a rule's action kind to the code that runs it.
	Actions map[string]Action
	// Filters maps a source to the code that applies the filters of its
	// rules. The rules of a source without one match every event.
	Filters map[string]FilterFunc
	// NodeID identifies this daemon; its runs are recovered at start.
	NodeID string
	// Changed reports that runs of a rule were created, started or finished.
	// Optional.
	Changed func(ruleID string)
	Now     func() time.Time
}

// Hub ingests events and runs the matched rules' actions for one daemon
// lifetime.
type Hub struct {
	deps   Deps
	ctx    context.Context
	cancel context.CancelFunc

	mu        sync.Mutex
	runs      sync.WaitGroup
	closeOnce sync.Once
}

// New builds a hub without starting it.
func New(deps Deps) *Hub {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Hub{deps: deps, ctx: ctx, cancel: cancel}
}

// Start fails runs a previous daemon process left unfinished and drops old
// events no run refers to.
func (h *Hub) Start() error {
	now := h.now()
	if err := h.deps.Store.InterruptUnfinishedRuns(h.ctx, h.deps.NodeID, now); err != nil {
		return fmt.Errorf("recover unfinished runs: %w", err)
	}
	if err := h.deps.Store.PruneEvents(h.ctx, now.Add(-eventRetention)); err != nil {
		log.Warn().Err(err).Msg("prune old hub events")
	}
	return nil
}

// Ingest stores event, applies the policies to every matched rule and
// starts the runs that were not skipped. A known dedupe key is a duplicate:
// it starts nothing. After an error, nothing was stored.
func (h *Hub) Ingest(ctx context.Context, event Event) (Ingested, error) {
	if event.DedupeKey == "" {
		return Ingested{}, ErrMissingDedupeKey
	}
	now := h.now()
	event.ID = uuid.Must(uuid.NewV7()).String()
	event.ReceivedAt = FormatTime(now)
	if event.OccurredAt == "" {
		event.OccurredAt = event.ReceivedAt
	}
	inserted, runs, err := h.deps.Store.Ingest(ctx, event, Planner{
		Matches:    func(rule Rule) bool { return h.matches(rule, event) },
		ShortSince: now.Add(-loopGuardShortWindow), LongSince: now.Add(-loopGuardLongWindow),
		Plan: func(rule Rule, activity Activity) Run { return newRun(rule, event, activity, now) },
	})
	if err != nil || !inserted {
		return Ingested{Duplicate: err == nil}, err
	}
	for _, run := range runs {
		h.changed(run.RuleID)
		if run.Status == RunPending {
			h.launch(run)
		}
	}
	return Ingested{Runs: runs}, nil
}

// matches applies the filters of rule, unless event is addressed to it.
// Filters that cannot be read match nothing.
func (h *Hub) matches(rule Rule, event Event) bool {
	filter := h.deps.Filters[event.Source]
	if filter == nil || event.RuleID != "" {
		return true
	}
	matched, err := filter(rule, event)
	if err != nil {
		log.Warn().Err(err).Str("ruleId", rule.ID).Msg("rule filters cannot be read; the rule does not match")
		return false
	}
	return matched
}

func newRun(rule Rule, event Event, activity Activity, now time.Time) Run {
	status, reason := decide(rule, event, activity)
	run := Run{
		ID: uuid.Must(uuid.NewV7()).String(), RuleID: rule.ID, EventID: event.ID,
		ProjectID: rule.ProjectID, NodeID: rule.NodeID, Subject: event.Subject, Status: status,
		CreatedAt: FormatTime(now), Source: event.Source, EventType: event.Type, Payload: event.Payload,
		OccurredAt: event.OccurredAt,
	}
	if reason != "" {
		run.SkipReason, run.FinishedAt = &reason, &run.CreatedAt
	}
	return run
}

// launch runs a pending run in the background, bound to the hub's lifetime.
func (h *Hub) launch(run Run) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.ctx.Err() != nil {
		return // left pending; the next start fails it
	}
	h.runs.Add(1)
	go func() {
		defer h.runs.Done()
		h.execute(h.ctx, run)
	}()
}

// execute runs one pending run to completion and records its result. A run
// that is no longer pending (or whose rule was deleted) is left alone.
func (h *Hub) execute(ctx context.Context, run Run) {
	started, err := h.deps.Store.StartRun(ctx, run.ID, h.now())
	if err != nil || !started {
		if err != nil {
			log.Warn().Err(err).Str("runId", run.ID).Msg("start hub run failed")
		}
		return
	}
	h.changed(run.RuleID)
	result := h.perform(ctx, run)
	// Record the result even when ctx was canceled mid-run.
	if err := h.deps.Store.CompleteRun(context.WithoutCancel(ctx), run.ID, result, h.now()); err != nil {
		log.Warn().Err(err).Str("runId", run.ID).Msg("record hub run result failed")
	}
	h.changed(run.RuleID)
}

func (h *Hub) perform(ctx context.Context, run Run) Result {
	rule, err := h.deps.Store.GetRule(ctx, run.RuleID)
	if err != nil {
		return Result{Status: RunFailed, ErrorCode: errorCodeNoAction, ErrorMessage: err.Error()}
	}
	action, ok := h.deps.Actions[rule.ActionKind]
	if !ok {
		return Result{
			Status: RunFailed, ErrorCode: errorCodeNoAction,
			ErrorMessage: "this daemon has no action " + rule.ActionKind,
		}
	}
	return action.Run(ctx, rule, run)
}

// Close stops new runs, cancels the running ones and waits for them to
// record their results. It is idempotent.
func (h *Hub) Close() {
	h.closeOnce.Do(func() {
		h.mu.Lock()
		h.cancel()
		h.mu.Unlock()
		h.runs.Wait()
	})
}

func (h *Hub) changed(ruleID string) {
	if h.deps.Changed != nil {
		h.deps.Changed(ruleID)
	}
}

func (h *Hub) now() time.Time {
	return h.deps.Now().UTC()
}
