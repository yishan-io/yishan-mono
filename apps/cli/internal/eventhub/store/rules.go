// Package store persists the event hub in SQLite: rules, events, runs and
// source cursors.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/eventhub"
)

const ruleColumns = `id, project_id, node_id, name, status, trigger_source, trigger_type, trigger_config,
	filters, action_kind, action_config, created_at, updated_at`

// Hub persists the event hub. Rules are its aggregate; events, runs and
// cursors are side tables of it.
type Hub struct {
	database *sql.DB
}

// NewHub creates an event hub store backed by database.
func NewHub(database *sql.DB) *Hub {
	return &Hub{database: database}
}

// CreateRule inserts rule and, when cursor is not empty, its source cursor.
func (store *Hub) CreateRule(ctx context.Context, rule eventhub.Rule, cursor string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO hub_rules (`+ruleColumns+`)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rule.ID, rule.ProjectID, rule.NodeID, rule.Name,
			rule.Status, rule.TriggerSource, rule.TriggerType, jsonText(rule.TriggerConfig), jsonText(rule.Filters),
			rule.ActionKind, jsonText(rule.ActionConfig), rule.CreatedAt, rule.UpdatedAt); err != nil {
			return fmt.Errorf("insert rule: %w", err)
		}
		return setCursor(ctx, tx, rule.TriggerSource, rule.ID, cursor, rule.UpdatedAt)
	})
}

// SaveRule writes every mutable field of rule and, when cursor is not
// empty, its source cursor.
func (store *Hub) SaveRule(ctx context.Context, rule eventhub.Rule, cursor string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		result, err := tx.ExecContext(ctx, `UPDATE hub_rules SET name = ?, status = ?, trigger_config = ?,
			filters = ?, action_kind = ?, action_config = ?, updated_at = ? WHERE id = ?`, rule.Name, rule.Status,
			jsonText(rule.TriggerConfig), jsonText(rule.Filters), rule.ActionKind, jsonText(rule.ActionConfig),
			rule.UpdatedAt, rule.ID)
		if err != nil {
			return fmt.Errorf("save rule: %w", err)
		}
		if err := requireRuleAffected(result, rule.ID); err != nil {
			return err
		}
		return setCursor(ctx, tx, rule.TriggerSource, rule.ID, cursor, rule.UpdatedAt)
	})
}

// DeleteRule removes a rule, its cursor, its runs (through the foreign key)
// and the events addressed to it.
func (store *Hub) DeleteRule(ctx context.Context, ruleID string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM hub_cursors WHERE key = ? AND source = (
			SELECT trigger_source FROM hub_rules WHERE id = ?)`, ruleID, ruleID); err != nil {
			return fmt.Errorf("delete rule cursor: %w", err)
		}
		result, err := tx.ExecContext(ctx, `DELETE FROM hub_rules WHERE id = ?`, ruleID)
		if err != nil {
			return fmt.Errorf("delete rule: %w", err)
		}
		if err := requireRuleAffected(result, ruleID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM hub_events WHERE rule_id = ?
			AND NOT EXISTS (SELECT 1 FROM hub_runs WHERE event_id = hub_events.id)`, ruleID); err != nil {
			return fmt.Errorf("delete rule events: %w", err)
		}
		return nil
	})
}

// GetRule returns one rule.
func (store *Hub) GetRule(ctx context.Context, ruleID string) (eventhub.Rule, error) {
	rule, err := scanRule(store.database.QueryRowContext(ctx,
		`SELECT `+ruleColumns+` FROM hub_rules WHERE id = ?`, ruleID))
	if errors.Is(err, sql.ErrNoRows) {
		return eventhub.Rule{}, fmt.Errorf("get rule %q: %w", ruleID, eventhub.ErrRuleNotFound)
	}
	if err != nil {
		return eventhub.Rule{}, fmt.Errorf("get rule %q: %w", ruleID, err)
	}
	return rule, nil
}

func (store *Hub) withTx(ctx context.Context, work func(*sql.Tx) error) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin hub transaction: %w", err)
	}
	if err := work(tx); err != nil {
		_ = tx.Rollback() // preserve the original error
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit hub transaction: %w", err)
	}
	return nil
}

type scanner interface{ Scan(...any) error }

func scanRule(row scanner) (eventhub.Rule, error) {
	var rule eventhub.Rule
	var triggerConfig, filters, actionConfig string
	err := row.Scan(&rule.ID, &rule.ProjectID, &rule.NodeID, &rule.Name, &rule.Status, &rule.TriggerSource,
		&rule.TriggerType, &triggerConfig, &filters, &rule.ActionKind, &actionConfig, &rule.CreatedAt, &rule.UpdatedAt)
	rule.TriggerConfig, rule.Filters, rule.ActionConfig = []byte(triggerConfig), []byte(filters), []byte(actionConfig)
	return rule, err
}

func requireRuleAffected(result sql.Result, ruleID string) error {
	affected, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read affected rule rows: %w", err)
	}
	if affected == 0 {
		return fmt.Errorf("rule %q: %w", ruleID, eventhub.ErrRuleNotFound)
	}
	return nil
}

// maxQueryValues bounds the values of one IN list.
const maxQueryValues = 500

// placeholders is the "?, ?, ?" of n values.
func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?, ", n), ", ")
}

// eachText calls visit with every row of a query that selects one text column.
func (store *Hub) eachText(ctx context.Context, query string, values []string, visit func(string)) error {
	arguments := make([]any, 0, len(values))
	for _, value := range values {
		arguments = append(arguments, value)
	}
	rows, err := store.database.QueryContext(ctx, query, arguments...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var text string
		if err := rows.Scan(&text); err != nil {
			return err
		}
		visit(text)
	}
	return rows.Err()
}

// jsonText stores an empty JSON document as an empty object.
func jsonText(raw []byte) string {
	if len(raw) == 0 {
		return "{}"
	}
	return string(raw)
}

func nullableText(value string) any {
	if value == "" {
		return nil
	}
	return value
}
