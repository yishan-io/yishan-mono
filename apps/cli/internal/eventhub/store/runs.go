package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"yishan/apps/cli/internal/eventhub"
)

const runColumns = `r.id, r.rule_id, r.event_id, r.project_id, r.node_id, r.subject, r.status, r.skip_reason,
	r.started_at, r.finished_at, r.response_body, r.error_code, r.error_message, r.error_details, r.session_id,
	r.agent_kind, r.prompt, r.workspace_id, r.created_at, e.source, e.type, e.payload, e.occurred_at`

// keptRunsPerRule bounds the history of runs that were not skipped.
const keptRunsPerRule = 200

// interruptedErrorCode marks runs a daemon stop left unfinished.
const interruptedErrorCode = "DAEMON_INTERRUPTED"

// ListRuns returns a rule's most recent runs, skipped ones included, newest
// event first.
func (store *Hub) ListRuns(ctx context.Context, ruleID string, limit int) ([]eventhub.Run, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT `+runColumns+`
		FROM hub_runs r JOIN hub_events e ON e.id = r.event_id
		WHERE r.rule_id = ?
		ORDER BY e.occurred_at DESC, r.created_at DESC LIMIT ?`, ruleID, limit)
	if err != nil {
		return nil, fmt.Errorf("list runs: %w", err)
	}
	defer rows.Close()
	runs := make([]eventhub.Run, 0)
	for rows.Next() {
		run, err := scanRun(rows)
		if err != nil {
			return nil, err
		}
		runs = append(runs, run)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate runs: %w", err)
	}
	return runs, nil
}

// RulesOfWorkspaces returns the rules that have a run that created one of the
// workspaces.
func (store *Hub) RulesOfWorkspaces(ctx context.Context, workspaceIDs []string) ([]string, error) {
	ruleIDs := []string{}
	for chunk := range slices.Chunk(workspaceIDs, maxQueryValues) {
		err := store.eachText(ctx, `SELECT DISTINCT rule_id FROM hub_runs WHERE workspace_id IN (`+
			placeholders(len(chunk))+`)`, chunk, func(ruleID string) { ruleIDs = append(ruleIDs, ruleID) })
		if err != nil {
			return nil, fmt.Errorf("find the rules of workspaces: %w", err)
		}
	}
	return ruleIDs, nil
}

func scanRun(row scanner) (eventhub.Run, error) {
	var run eventhub.Run
	var payload string
	if err := row.Scan(&run.ID, &run.RuleID, &run.EventID, &run.ProjectID, &run.NodeID, &run.Subject,
		&run.Status, &run.SkipReason, &run.StartedAt, &run.FinishedAt, &run.ResponseBody, &run.ErrorCode,
		&run.ErrorMessage, &run.ErrorDetails, &run.SessionID, &run.AgentKind, &run.Prompt, &run.WorkspaceID,
		&run.CreatedAt,
		&run.Source, &run.EventType, &payload, &run.OccurredAt); err != nil {
		return eventhub.Run{}, fmt.Errorf("scan run: %w", err)
	}
	run.Payload = json.RawMessage(payload)
	return run, nil
}

// StartRun moves a pending run to running. It reports false when the run is
// no longer pending.
func (store *Hub) StartRun(ctx context.Context, runID string, at time.Time) (bool, error) {
	result, err := store.database.ExecContext(ctx, `UPDATE hub_runs SET status = 'running', started_at = ?
		WHERE id = ? AND status = 'pending'`, eventhub.FormatTime(at), runID)
	if err != nil {
		return false, fmt.Errorf("start run: %w", err)
	}
	affected, err := result.RowsAffected()
	return affected > 0, err
}

// CompleteRun records a run's terminal result and prunes old history, in
// one transaction.
func (store *Hub) CompleteRun(ctx context.Context, runID string, result eventhub.Result, at time.Time) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		var ruleID string
		if err := tx.QueryRowContext(ctx, `SELECT rule_id FROM hub_runs WHERE id = ?`, runID).
			Scan(&ruleID); err != nil {
			return fmt.Errorf("find run %q: %w", runID, err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE hub_runs SET status = ?, finished_at = ?, response_body = ?,
			error_code = ?, error_message = ?, session_id = ?, agent_kind = ?, prompt = ?,
			workspace_id = ?
			WHERE id = ? AND status IN ('pending', 'running')`, result.Status, eventhub.FormatTime(at),
			nullableText(result.ResponseBody), nullableText(result.ErrorCode), nullableText(result.ErrorMessage),
			nullableText(result.SessionID), nullableText(result.AgentKind), nullableText(result.Prompt),
			nullableText(result.WorkspaceID), runID); err != nil {
			return fmt.Errorf("complete run: %w", err)
		}
		return pruneRuns(ctx, tx, ruleID)
	})
}

func pruneRuns(ctx context.Context, tx *sql.Tx, ruleID string) error {
	_, err := tx.ExecContext(ctx, `DELETE FROM hub_runs WHERE rule_id = ? AND status != 'skipped' AND id NOT IN (
		SELECT r.id FROM hub_runs r JOIN hub_events e ON e.id = r.event_id
		WHERE r.rule_id = ? AND r.status != 'skipped' ORDER BY e.occurred_at DESC, r.created_at DESC LIMIT ?)`,
		ruleID, ruleID, keptRunsPerRule)
	if err != nil {
		return fmt.Errorf("prune runs: %w", err)
	}
	return nil
}

// InterruptUnfinishedRuns fails every pending or running run on nodeID; it
// is called at startup, when no run of this daemon can still be in flight.
func (store *Hub) InterruptUnfinishedRuns(ctx context.Context, nodeID string, at time.Time) error {
	_, err := store.database.ExecContext(ctx, `UPDATE hub_runs SET status = 'failed', finished_at = ?,
		error_code = ?, error_message = 'the daemon stopped before the run finished'
		WHERE node_id = ? AND status IN ('pending', 'running')`, eventhub.FormatTime(at), interruptedErrorCode, nodeID)
	if err != nil {
		return fmt.Errorf("interrupt unfinished runs: %w", err)
	}
	return nil
}

func insertRun(ctx context.Context, exec sqlExecer, run eventhub.Run) error {
	_, err := exec.ExecContext(ctx, `INSERT INTO hub_runs (id, rule_id, event_id, project_id, node_id, subject,
		status, skip_reason, started_at, finished_at, response_body, error_code, error_message, error_details,
		session_id, agent_kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		run.ID, run.RuleID, run.EventID, run.ProjectID, run.NodeID, run.Subject, run.Status, run.SkipReason,
		run.StartedAt, run.FinishedAt, run.ResponseBody, run.ErrorCode, run.ErrorMessage, run.ErrorDetails,
		run.SessionID, run.AgentKind, run.CreatedAt)
	if err != nil {
		return fmt.Errorf("insert run: %w", err)
	}
	return nil
}
