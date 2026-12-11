package schedule

import (
	"context"
	"fmt"
	"time"

	"yishan/apps/cli/internal/eventhub"

	"github.com/rs/zerolog/log"
)

// snapshot returns every active rule's next occurrence. A rule without a
// cursor gets one; an overdue rule that is not protected (armed or being
// claimed by the clock) is caught up by its rule and fast-forwarded.
func (s *Source) snapshot(ctx context.Context, protected []Occurrence) ([]Occurrence, error) {
	protectedIDs := make(map[string]bool, len(protected))
	for _, occurrence := range protected {
		protectedIDs[occurrence.RuleID] = true
	}
	states, err := s.deps.Store.ListActiveRuleStates(ctx, eventhub.SourceSchedule, s.deps.NodeID)
	if err != nil {
		return nil, err
	}
	occurrences := make([]Occurrence, 0, len(states))
	for _, state := range states {
		due, err := s.nextOccurrence(ctx, state, protectedIDs[state.Rule.ID])
		if err != nil {
			return nil, err
		}
		occurrences = append(occurrences, Occurrence{RuleID: state.Rule.ID, Due: due})
	}
	return occurrences, nil
}

func (s *Source) nextOccurrence(ctx context.Context, state eventhub.RuleState, protected bool) (time.Time, error) {
	ruleID, now := state.Rule.ID, s.now()
	config, err := ParseConfig(state.Rule.TriggerConfig)
	if err != nil {
		return time.Time{}, fmt.Errorf("rule %q: %w", ruleID, err)
	}
	if state.Cursor == nil {
		next, _, err := s.advance(ctx, ruleID, config, "", now)
		return next, err
	}
	due, err := eventhub.ParseTime(*state.Cursor)
	if err != nil {
		return time.Time{}, fmt.Errorf("parse next occurrence of rule %q: %w", ruleID, err)
	}
	if protected || !due.Before(now) {
		return due, nil
	}
	next, moved, err := s.advance(ctx, ruleID, config, *state.Cursor, now)
	if err != nil || !moved || config.CatchUp != CatchUpLatest {
		return next, err
	}
	missed := latestMissed(config, due, now)
	if _, err := s.deps.Ingest(ctx, Tick(ruleID, missed)); err != nil {
		log.Warn().Err(err).Str("ruleId", ruleID).Msg("catch up a missed schedule occurrence")
	}
	return next, nil
}

// advance moves a rule's cursor from expected to its first occurrence after
// now and reports whether it moved it. When another writer moved it first,
// the next snapshot reads that.
func (s *Source) advance(
	ctx context.Context,
	ruleID string,
	config Config,
	expected string,
	now time.Time,
) (time.Time, bool, error) {
	next, err := config.Next(now)
	if err != nil {
		return time.Time{}, false, fmt.Errorf("compute next occurrence of rule %q: %w", ruleID, err)
	}
	moved, err := s.deps.Store.AdvanceCursor(ctx, eventhub.SourceSchedule, ruleID, expected,
		eventhub.FormatTime(next), now)
	return next, moved, err
}

// latestMissed returns the newest occurrence at or before now, starting
// from the missed occurrence due.
func latestMissed(config Config, due time.Time, now time.Time) time.Time {
	for range maxCatchUpSteps {
		next, err := config.Next(due)
		if err != nil || next.After(now) {
			break
		}
		due = next
	}
	return due
}
