package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/eventhub"
)

// keptSkippedRunsPerRule bounds the history of skipped runs.
const keptSkippedRunsPerRule = 20

// Ingest stores event unless its dedupe key is known and inserts the run
// planner builds for each matched rule, in one transaction. It reports false,
// and inserts nothing, for a known event.
func (store *Hub) Ingest(
	ctx context.Context,
	event eventhub.Event,
	planner eventhub.Planner,
) (bool, []eventhub.Run, error) {
	var runs []eventhub.Run
	inserted := false
	err := store.withTx(ctx, func(tx *sql.Tx) error {
		var err error
		inserted, err = insertEvent(ctx, tx, event)
		if err != nil || !inserted {
			return err
		}
		runs, err = planRuns(ctx, tx, event, planner)
		return err
	})
	if err != nil {
		return false, nil, err
	}
	return inserted, runs, nil
}

func insertEvent(ctx context.Context, tx *sql.Tx, event eventhub.Event) (bool, error) {
	result, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO hub_events (id, source, type, subject, rule_id,
		dedupe_key, payload, occurred_at, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, event.ID, event.Source,
		event.Type, event.Subject, nullableText(event.RuleID), event.DedupeKey, jsonText(event.Payload),
		event.OccurredAt, event.ReceivedAt)
	if err != nil {
		return false, fmt.Errorf("insert hub event: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("read inserted hub event: %w", err)
	}
	return affected > 0, nil
}

func planRuns(
	ctx context.Context,
	tx *sql.Tx,
	event eventhub.Event,
	planner eventhub.Planner,
) ([]eventhub.Run, error) {
	rules, err := matchRules(ctx, tx, event)
	if err != nil {
		return nil, err
	}
	runs := make([]eventhub.Run, 0, len(rules))
	for _, rule := range rules {
		if !planner.Matches(rule) {
			continue
		}
		activity, err := ruleActivity(ctx, tx, rule.ID, event, planner)
		if err != nil {
			return nil, err
		}
		run := planner.Plan(rule, activity)
		if err := insertRun(ctx, tx, run); err != nil {
			return nil, err
		}
		if err := pruneSkipped(ctx, tx, run); err != nil {
			return nil, err
		}
		runs = append(runs, run)
	}
	return runs, nil
}

// ruleActivity reads what a rule did for the event's subject: whether it
// still runs, and how often events of the same source started it lately.
// Manual and test runs, which a person asked for, are not counted.
func ruleActivity(
	ctx context.Context,
	tx *sql.Tx,
	ruleID string,
	event eventhub.Event,
	planner eventhub.Planner,
) (eventhub.Activity, error) {
	var activity eventhub.Activity
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM hub_runs WHERE rule_id = ? AND subject = ?
		AND status IN ('pending', 'running'))`, ruleID, event.Subject).Scan(&activity.Busy); err != nil {
		return eventhub.Activity{}, fmt.Errorf("check running rule %q: %w", ruleID, err)
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*), COUNT(CASE WHEN r.created_at > ? THEN 1 END)
		FROM hub_runs r JOIN hub_events e ON e.id = r.event_id
		WHERE r.rule_id = ? AND r.subject = ? AND r.status != 'skipped' AND r.created_at > ? AND e.source = ?`,
		eventhub.FormatTime(planner.ShortSince), ruleID, event.Subject, eventhub.FormatTime(planner.LongSince),
		event.Source).Scan(&activity.LongRuns, &activity.ShortRuns); err != nil {
		return eventhub.Activity{}, fmt.Errorf("count recent runs of rule %q: %w", ruleID, err)
	}
	return activity, nil
}

// matchRules returns the rule an event is addressed to, or else every
// active rule of its source and type. The planner applies their filters.
func matchRules(ctx context.Context, tx *sql.Tx, event eventhub.Event) ([]eventhub.Rule, error) {
	if event.RuleID != "" {
		rule, err := scanRule(tx.QueryRowContext(ctx, `SELECT `+ruleColumns+` FROM hub_rules WHERE id = ?`,
			event.RuleID))
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, fmt.Errorf("find rule %q: %w", event.RuleID, err)
		}
		return []eventhub.Rule{rule}, nil
	}
	rows, err := tx.QueryContext(ctx, `SELECT `+ruleColumns+` FROM hub_rules
		WHERE trigger_source = ? AND trigger_type = ? AND status = 'active' ORDER BY id`, event.Source, event.Type)
	if err != nil {
		return nil, fmt.Errorf("match rules: %w", err)
	}
	defer rows.Close()
	rules := make([]eventhub.Rule, 0)
	for rows.Next() {
		rule, err := scanRule(rows)
		if err != nil {
			return nil, fmt.Errorf("scan matched rule: %w", err)
		}
		rules = append(rules, rule)
	}
	return rules, rows.Err()
}

func pruneSkipped(ctx context.Context, tx *sql.Tx, run eventhub.Run) error {
	if run.Status != eventhub.RunSkipped {
		return nil
	}
	_, err := tx.ExecContext(ctx, `DELETE FROM hub_runs WHERE rule_id = ? AND status = 'skipped' AND id NOT IN (
		SELECT id FROM hub_runs WHERE rule_id = ? AND status = 'skipped' ORDER BY created_at DESC, id DESC LIMIT ?)`,
		run.RuleID, run.RuleID, keptSkippedRunsPerRule)
	if err != nil {
		return fmt.Errorf("prune skipped runs: %w", err)
	}
	return nil
}

// PruneEvents deletes events received before before that no run refers to.
func (store *Hub) PruneEvents(ctx context.Context, before time.Time) error {
	_, err := store.database.ExecContext(ctx, `DELETE FROM hub_events WHERE received_at < ?
		AND NOT EXISTS (SELECT 1 FROM hub_runs WHERE event_id = hub_events.id)`, eventhub.FormatTime(before))
	if err != nil {
		return fmt.Errorf("prune hub events: %w", err)
	}
	return nil
}

const eventColumns = `id, source, type, subject, rule_id, dedupe_key, payload, occurred_at, received_at`

// GetEvent returns one event.
func (store *Hub) GetEvent(ctx context.Context, eventID string) (eventhub.Event, error) {
	event, err := scanEvent(store.database.QueryRowContext(ctx, `SELECT `+eventColumns+` FROM hub_events
		WHERE id = ?`, eventID))
	if errors.Is(err, sql.ErrNoRows) {
		return eventhub.Event{}, fmt.Errorf("get event %q: %w", eventID, eventhub.ErrEventNotFound)
	}
	if err != nil {
		return eventhub.Event{}, fmt.Errorf("get event %q: %w", eventID, err)
	}
	return event, nil
}

// RecentEvents returns the newest events of a source and type that were
// sent to every rule, the ones a rule can be tested with. Events addressed
// to one rule (schedule ticks, manual runs, tests) are left out.
func (store *Hub) RecentEvents(
	ctx context.Context,
	source string,
	eventType string,
	limit int,
) ([]eventhub.Event, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT `+eventColumns+` FROM hub_events
		WHERE source = ? AND type = ? AND rule_id IS NULL
		ORDER BY occurred_at DESC, id DESC LIMIT ?`, source, eventType, limit)
	if err != nil {
		return nil, fmt.Errorf("list recent events: %w", err)
	}
	defer rows.Close()
	events := make([]eventhub.Event, 0)
	for rows.Next() {
		event, err := scanEvent(rows)
		if err != nil {
			return nil, fmt.Errorf("scan event: %w", err)
		}
		events = append(events, event)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate events: %w", err)
	}
	return events, nil
}

func scanEvent(row scanner) (eventhub.Event, error) {
	var event eventhub.Event
	var ruleID sql.NullString
	var payload string
	if err := row.Scan(&event.ID, &event.Source, &event.Type, &event.Subject, &ruleID, &event.DedupeKey,
		&payload, &event.OccurredAt, &event.ReceivedAt); err != nil {
		return eventhub.Event{}, err
	}
	event.RuleID, event.Payload = ruleID.String, json.RawMessage(payload)
	return event, nil
}
