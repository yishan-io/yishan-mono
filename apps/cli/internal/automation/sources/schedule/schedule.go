// Package schedule is the schedule source of Automations: a clock that sends a
// schedule.due event to a rule at each occurrence of its cron schedule. A
// rule's next occurrence is its source cursor.
package schedule

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/eventhub"
)

// Catch-up rules: what happens to occurrences missed while the daemon was
// down or busy past dueCutoff.
const (
	// CatchUpNone skips missed occurrences.
	CatchUpNone = "none"
	// CatchUpLatest runs the newest missed occurrence once.
	CatchUpLatest = "latest"
)

// claimWindow is how long after its due time an occurrence may still be
// claimed.
const claimWindow = time.Minute

// maxCatchUpSteps bounds the walk over missed occurrences.
const maxCatchUpSteps = 100_000

// ErrClaimRejected reports an occurrence that is no longer due or was
// already claimed.
var ErrClaimRejected = errors.New("schedule occurrence is no longer claimable")

// Config is the trigger_config of a schedule rule.
type Config struct {
	Cron     string `json:"cron"`
	Timezone string `json:"timezone"`
	CatchUp  string `json:"catchUp"`
}

// ParseConfig reads a rule's trigger_config.
func ParseConfig(raw json.RawMessage) (Config, error) {
	var config Config
	if err := json.Unmarshal(raw, &config); err != nil {
		return Config{}, fmt.Errorf("read schedule config: %w", err)
	}
	return config, nil
}

// Next returns the first occurrence strictly after from.
func (config Config) Next(from time.Time) (time.Time, error) {
	return NextRunAt(config.Cron, config.Timezone, from)
}

// Tick is the event of a rule's occurrence due at due. Its dedupe key makes
// one occurrence start at most one run, however often it is sent.
func Tick(ruleID string, due time.Time) eventhub.Event {
	at := eventhub.FormatTime(due)
	return eventhub.Event{
		Source: eventhub.SourceSchedule, Type: eventhub.TypeScheduleDue, Subject: ruleID, RuleID: ruleID,
		DedupeKey: eventhub.SourceSchedule + ":" + ruleID + ":" + at, OccurredAt: at,
	}
}

// Store reads schedule rules and moves their cursors.
type Store interface {
	RuleState(ctx context.Context, ruleID string) (eventhub.RuleState, error)
	ListActiveRuleStates(ctx context.Context, source, nodeID string) ([]eventhub.RuleState, error)
	AdvanceCursor(ctx context.Context, source, key, expected, next string, at time.Time) (bool, error)
}

// Deps are the schedule source's dependencies.
type Deps struct {
	Store  Store
	Ingest func(ctx context.Context, event eventhub.Event) (eventhub.Ingested, error)
	// NodeID identifies this daemon; only its rules are scheduled here.
	NodeID string
	Now    func() time.Time
}

// Source drives the schedule clock for one daemon lifetime.
type Source struct {
	deps  Deps
	clock *Clock
}

// New builds the schedule source without starting it.
func New(deps Deps) (*Source, error) {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	source := &Source{deps: deps}
	clock, err := NewClock(source.snapshot, source.claim)
	if err != nil {
		return nil, err
	}
	clock.now = deps.Now
	source.clock = clock
	return source, nil
}

// Start reads the stored schedule and starts the clock.
func (s *Source) Start() error { return s.clock.Start() }

// Refresh asks the clock to re-read the stored schedule; call it after a
// schedule rule changed.
func (s *Source) Refresh() { s.clock.Refresh() }

// Close stops the clock.
func (s *Source) Close() { s.clock.Close() }

func (s *Source) now() time.Time {
	return s.deps.Now().UTC()
}

// claim fires the occurrence of ruleID due at due: the rule must still be
// active with that cursor, and now must fall within the claim window. It
// moves the cursor to the next occurrence, then sends the tick.
func (s *Source) claim(ctx context.Context, ruleID string, due time.Time) (time.Time, error) {
	now := s.now()
	if now.Before(due) || now.Sub(due) > claimWindow {
		return time.Time{}, ErrClaimRejected
	}
	state, err := s.deps.Store.RuleState(ctx, ruleID)
	if err != nil || state.Rule.Status != eventhub.StatusActive || state.Cursor == nil {
		return time.Time{}, ErrClaimRejected
	}
	config, err := ParseConfig(state.Rule.TriggerConfig)
	if err != nil {
		return time.Time{}, err
	}
	next, err := config.Next(now)
	if err != nil {
		return time.Time{}, fmt.Errorf("compute next occurrence of rule %q: %w", ruleID, err)
	}
	moved, err := s.deps.Store.AdvanceCursor(ctx, eventhub.SourceSchedule, ruleID,
		eventhub.FormatTime(due), eventhub.FormatTime(next), now)
	if err != nil || !moved {
		return time.Time{}, errors.Join(ErrClaimRejected, err)
	}
	if _, err := s.deps.Ingest(ctx, Tick(ruleID, due)); err != nil {
		return next, fmt.Errorf("send schedule tick of rule %q: %w", ruleID, err)
	}
	return next, nil
}
