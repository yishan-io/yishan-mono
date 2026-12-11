package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/eventhub"
)

// ruleStateQuery reads rules with their cursor, the newest event of their
// own source that started a run, and their newest finished, not skipped run.
const ruleStateQuery = `SELECT r.id, r.project_id, r.node_id, r.name, r.status, r.trigger_source,
	r.trigger_type, r.trigger_config, r.filters, r.action_kind, r.action_config, r.created_at, r.updated_at,
	c.value,
	(SELECT MAX(e.occurred_at) FROM hub_runs x JOIN hub_events e ON e.id = x.event_id
		WHERE x.rule_id = r.id AND x.status != 'skipped' AND e.source = r.trigger_source),
	l.id, l.status, l.finished_at, l.error_code, l.error_message
FROM hub_rules r
LEFT JOIN hub_cursors c ON c.source = r.trigger_source AND c.key = r.id
LEFT JOIN hub_runs l ON l.id = (SELECT y.id FROM hub_runs y
	WHERE y.rule_id = r.id AND y.finished_at IS NOT NULL AND y.status != 'skipped'
	ORDER BY y.finished_at DESC, y.id DESC LIMIT 1)`

// RuleState returns one rule with its state.
func (store *Hub) RuleState(ctx context.Context, ruleID string) (eventhub.RuleState, error) {
	state, err := scanRuleState(store.database.QueryRowContext(ctx, ruleStateQuery+` WHERE r.id = ?`, ruleID))
	if errors.Is(err, sql.ErrNoRows) {
		return eventhub.RuleState{}, fmt.Errorf("get rule %q: %w", ruleID, eventhub.ErrRuleNotFound)
	}
	if err != nil {
		return eventhub.RuleState{}, fmt.Errorf("get rule %q: %w", ruleID, err)
	}
	return state, nil
}

// ListRuleStates returns the rules, optionally of one trigger source and
// one project, newest first.
func (store *Hub) ListRuleStates(
	ctx context.Context,
	source string,
	projectID string,
) ([]eventhub.RuleState, error) {
	query := ruleStateQuery + ` WHERE 1 = 1`
	arguments := []any{}
	if source != "" {
		query += ` AND r.trigger_source = ?`
		arguments = append(arguments, source)
	}
	if projectID != "" {
		query += ` AND r.project_id = ?`
		arguments = append(arguments, projectID)
	}
	return store.listRuleStates(ctx, query+` ORDER BY r.created_at DESC, r.id`, arguments...)
}

// ListActiveRuleStates returns the active rules of a trigger source on
// nodeID.
func (store *Hub) ListActiveRuleStates(
	ctx context.Context,
	source string,
	nodeID string,
) ([]eventhub.RuleState, error) {
	return store.listRuleStates(ctx, ruleStateQuery+` WHERE r.trigger_source = ? AND r.node_id = ?
		AND r.status = 'active' ORDER BY r.id`, source, nodeID)
}

func (store *Hub) listRuleStates(ctx context.Context, query string, arguments ...any) ([]eventhub.RuleState, error) {
	rows, err := store.database.QueryContext(ctx, query, arguments...)
	if err != nil {
		return nil, fmt.Errorf("list rules: %w", err)
	}
	defer rows.Close()
	states := make([]eventhub.RuleState, 0)
	for rows.Next() {
		state, err := scanRuleState(rows)
		if err != nil {
			return nil, fmt.Errorf("scan rule: %w", err)
		}
		states = append(states, state)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate rules: %w", err)
	}
	return states, nil
}

func scanRuleState(row scanner) (eventhub.RuleState, error) {
	var state eventhub.RuleState
	var triggerConfig, filters, actionConfig string
	var lastID, lastStatus sql.NullString
	var last eventhub.Run
	rule := &state.Rule
	err := row.Scan(&rule.ID, &rule.ProjectID, &rule.NodeID, &rule.Name, &rule.Status, &rule.TriggerSource,
		&rule.TriggerType, &triggerConfig, &filters, &rule.ActionKind, &actionConfig, &rule.CreatedAt,
		&rule.UpdatedAt, &state.Cursor, &state.LastFiredAt,
		&lastID, &lastStatus, &last.FinishedAt, &last.ErrorCode, &last.ErrorMessage)
	if err != nil {
		return eventhub.RuleState{}, err
	}
	rule.TriggerConfig, rule.Filters, rule.ActionConfig = []byte(triggerConfig), []byte(filters), []byte(actionConfig)
	if lastID.Valid {
		last.ID, last.RuleID, last.Status = lastID.String, rule.ID, lastStatus.String
		state.LastRun = &last
	}
	return state, nil
}
