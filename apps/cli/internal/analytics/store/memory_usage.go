package store

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"yishan/apps/cli/internal/analytics"
)

// weekBucket is the UTC Monday that starts the week of the "at" column, in
// Unix milliseconds. Day 0 (1970-01-01) was a Thursday.
const weekBucket = "(((at / 86400000) - (((at / 86400000) + 3) % 7)) * 86400000)"

// memoryWhere builds the predicate on a memory usage table (no leading
// WHERE) for filter. The optional alias prefixes every column.
func memoryWhere(filter analytics.OverviewFilter, alias string) (string, []any) {
	clauses := []string{alias + "at >= ?", alias + "at <= ?"}
	args := []any{filter.Since.UnixMilli(), filter.Until.UnixMilli()}
	if filter.ProjectID != "" {
		clauses = append(clauses, alias+"project_id = ?")
		args = append(args, filter.ProjectID)
	}
	return strings.Join(clauses, " AND "), args
}

// memoryWeekKey identifies one row of the result.
type memoryWeekKey struct {
	bucket int64
	agent  string
}

// memoryWeeks collects the rows of both tables by week and agent.
type memoryWeeks struct {
	order []memoryWeekKey
	rows  map[memoryWeekKey]*analytics.OverviewMemoryWeek
}

func (w *memoryWeeks) row(bucket int64, agent string) *analytics.OverviewMemoryWeek {
	key := memoryWeekKey{bucket: bucket, agent: agent}
	if row, ok := w.rows[key]; ok {
		return row
	}
	row := &analytics.OverviewMemoryWeek{
		WeekStartUtc: time.UnixMilli(bucket).UTC().Format(time.RFC3339), Agent: agent,
	}
	w.rows[key] = row
	w.order = append(w.order, key)
	return row
}

// GetMemoryUsage returns the session starts and memory tool calls per UTC
// week and agent.
func (s *Analytics) GetMemoryUsage(
	ctx context.Context, filter analytics.OverviewFilter,
) (analytics.OverviewMemoryUsageResult, error) {
	weeks := &memoryWeeks{rows: map[memoryWeekKey]*analytics.OverviewMemoryWeek{}}
	if err := s.addMemoryRenders(ctx, filter, weeks); err != nil {
		return analytics.OverviewMemoryUsageResult{}, err
	}
	if err := s.addMemoryToolUses(ctx, filter, weeks); err != nil {
		return analytics.OverviewMemoryUsageResult{}, err
	}
	result := analytics.OverviewMemoryUsageResult{Weeks: make([]analytics.OverviewMemoryWeek, 0, len(weeks.order))}
	sortMemoryWeekKeys(weeks.order)
	for _, key := range weeks.order {
		result.Weeks = append(result.Weeks, *weeks.rows[key])
	}
	return result, nil
}

func (s *Analytics) addMemoryRenders(ctx context.Context, filter analytics.OverviewFilter, weeks *memoryWeeks) error {
	where, args := memoryWhere(filter, "")
	rows, err := s.database.QueryContext(ctx, `SELECT `+weekBucket+` AS bucket, agent,
		COUNT(*), COUNT(DISTINCT session_id), SUM(total_tokens), SUM(pinned_tokens), SUM(user_tokens),
		SUM(project_tokens), SUM(entries_full + entries_listed), SUM(entries_omitted)
		FROM memory_renders WHERE `+where+` GROUP BY bucket, agent`, args...)
	if err != nil {
		return fmt.Errorf("query memory renders: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var bucket int64
		var agent string
		var r analytics.OverviewMemoryWeek
		if err := rows.Scan(&bucket, &agent, &r.Renders, &r.Sessions, &r.InjectedTokens, &r.PinnedTokens,
			&r.UserTokens, &r.ProjectTokens, &r.EntriesShown, &r.EntriesOmitted); err != nil {
			return fmt.Errorf("scan memory renders: %w", err)
		}
		row := weeks.row(bucket, agent)
		r.WeekStartUtc, r.Agent = row.WeekStartUtc, row.Agent
		*row = r
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate memory renders: %w", err)
	}
	return nil
}

// memoryToolUsesQuery sums the tool calls, up to its WHERE predicate; a search counts as followed by a
// read when the same session read an entry after it.
const memoryToolUsesQuery = `SELECT ` + weekBucket + ` AS bucket, agent,
	SUM(tool = 'search'),
	SUM(tool = 'search' AND failed = 0 AND result_count = 0),
	SUM(tool = 'search' AND session_id <> '' AND EXISTS (
		SELECT 1 FROM memory_tool_uses r WHERE r.session_id = u.session_id AND r.agent = u.agent
		AND r.tool = 'read' AND r.id > u.id)),
	SUM(tool = 'read'),
	SUM(CASE WHEN tool = 'save' AND failed = 0 THEN result_count ELSE 0 END),
	SUM(failed)
	FROM memory_tool_uses u WHERE `

func (s *Analytics) addMemoryToolUses(ctx context.Context, filter analytics.OverviewFilter, weeks *memoryWeeks) error {
	where, args := memoryWhere(filter, "u.")
	rows, err := s.database.QueryContext(ctx, memoryToolUsesQuery+where+" GROUP BY bucket, agent", args...)
	if err != nil {
		return fmt.Errorf("query memory tool uses: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var bucket int64
		var agent string
		var searches, zeroHit, thenRead, reads, saves, failed int64
		if err := rows.Scan(&bucket, &agent, &searches, &zeroHit, &thenRead, &reads, &saves, &failed); err != nil {
			return fmt.Errorf("scan memory tool uses: %w", err)
		}
		row := weeks.row(bucket, agent)
		row.Searches, row.ZeroHitSearches, row.SearchesThenRead = searches, zeroHit, thenRead
		row.Reads, row.Saves, row.FailedCalls = reads, saves, failed
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate memory tool uses: %w", err)
	}
	return nil
}

// sortMemoryWeekKeys orders rows by week, then agent.
func sortMemoryWeekKeys(keys []memoryWeekKey) {
	slices.SortFunc(keys, func(a, b memoryWeekKey) int {
		if a.bucket != b.bucket {
			return cmp.Compare(a.bucket, b.bucket)
		}
		return strings.Compare(a.agent, b.agent)
	})
}
