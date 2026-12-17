// Package usagelog writes the memory usage log to the daemon's local SQLite
// database: the memory_renders and memory_tool_uses tables. Nothing leaves
// this device; Overview reads the tables.
package usagelog

import (
	"context"
	"database/sql"
	"fmt"

	"yishan/apps/cli/internal/memory"
)

// Store appends to the memory usage log.
type Store struct {
	database *sql.DB
}

var _ memory.UsageRecorder = (*Store)(nil)

// New returns a Store over the migrated daemon database, or nil without one.
func New(database *sql.DB) *Store {
	if database == nil {
		return nil
	}
	return &Store{database: database}
}

// RecordRender appends what one session start injected.
func (s *Store) RecordRender(ctx context.Context, use memory.RenderUse) error {
	_, err := s.database.ExecContext(ctx, `INSERT INTO memory_renders (
		at, session_id, agent, project_id, budget_chars, total_chars, total_tokens,
		pinned_tokens, user_tokens, project_tokens, entries_full, entries_listed, entries_omitted
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		use.At.UnixMilli(), use.Caller.SessionID, use.Caller.Agent, use.ProjectID, use.Budget,
		use.Chars, use.Tokens, use.Pinned.Tokens, use.User.Tokens, use.Project.Tokens,
		use.Pinned.Full+use.User.Full+use.Project.Full,
		use.Pinned.Listed+use.User.Listed+use.Project.Listed,
		use.Pinned.Omitted+use.User.Omitted+use.Project.Omitted,
	)
	if err != nil {
		return fmt.Errorf("insert memory render: %w", err)
	}
	return nil
}

// RecordToolUse appends one memory tool call.
func (s *Store) RecordToolUse(ctx context.Context, use memory.ToolUse) error {
	failed := 0
	if use.Failed {
		failed = 1
	}
	_, err := s.database.ExecContext(ctx, `INSERT INTO memory_tool_uses (
		at, session_id, agent, project_id, tool, result_count, failed
	) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		use.At.UnixMilli(), use.Caller.SessionID, use.Caller.Agent, use.ProjectID, use.Tool,
		use.ResultCount, failed,
	)
	if err != nil {
		return fmt.Errorf("insert memory tool use: %w", err)
	}
	return nil
}
