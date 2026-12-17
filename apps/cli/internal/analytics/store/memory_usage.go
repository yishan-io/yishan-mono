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

// Bucket expressions over the "at" column, in Unix milliseconds: the UTC day,
// or the UTC Monday that starts the week. Day 0 (1970-01-01) was a Thursday.
const (
	dayBucket  = "((at / 86400000) * 86400000)"
	weekBucket = "(((at / 86400000) - (((at / 86400000) + 3) % 7)) * 86400000)"
)

func memoryBucket(granularity analytics.OverviewGranularity) string {
	if granularity == analytics.OverviewGranularityDay {
		return dayBucket
	}
	return weekBucket
}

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

// memoryBucketKey identifies one row of the result.
type memoryBucketKey struct {
	bucket int64
	agent  string
}

// memoryBuckets collects the rows of both tables by bucket and agent.
type memoryBuckets struct {
	order []memoryBucketKey
	rows  map[memoryBucketKey]*analytics.OverviewMemoryBucket
}

func (b *memoryBuckets) row(bucket int64, agent string) *analytics.OverviewMemoryBucket {
	key := memoryBucketKey{bucket: bucket, agent: agent}
	if row, ok := b.rows[key]; ok {
		return row
	}
	row := &analytics.OverviewMemoryBucket{
		BucketStartUtc: time.UnixMilli(bucket).UTC().Format(time.RFC3339), Agent: agent,
	}
	b.rows[key] = row
	b.order = append(b.order, key)
	return row
}

// GetMemoryUsage returns the session starts and memory tool calls per UTC day
// or week, and agent.
func (s *Analytics) GetMemoryUsage(
	ctx context.Context, filter analytics.OverviewFilter, granularity analytics.OverviewGranularity,
) (analytics.OverviewMemoryUsageResult, error) {
	buckets := &memoryBuckets{rows: map[memoryBucketKey]*analytics.OverviewMemoryBucket{}}
	bucket := memoryBucket(granularity)
	if err := s.addMemoryRenders(ctx, filter, bucket, buckets); err != nil {
		return analytics.OverviewMemoryUsageResult{}, err
	}
	if err := s.addMemoryToolUses(ctx, filter, bucket, buckets); err != nil {
		return analytics.OverviewMemoryUsageResult{}, err
	}
	result := analytics.OverviewMemoryUsageResult{
		Buckets: make([]analytics.OverviewMemoryBucket, 0, len(buckets.order)),
	}
	sortMemoryBucketKeys(buckets.order)
	for _, key := range buckets.order {
		result.Buckets = append(result.Buckets, *buckets.rows[key])
	}
	return result, nil
}

func (s *Analytics) addMemoryRenders(
	ctx context.Context, filter analytics.OverviewFilter, bucketExpr string, buckets *memoryBuckets,
) error {
	where, args := memoryWhere(filter, "")
	rows, err := s.database.QueryContext(ctx, `SELECT `+bucketExpr+` AS bucket, agent,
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
		var r analytics.OverviewMemoryBucket
		if err := rows.Scan(&bucket, &agent, &r.Renders, &r.Sessions, &r.InjectedTokens, &r.PinnedTokens,
			&r.UserTokens, &r.ProjectTokens, &r.EntriesShown, &r.EntriesOmitted); err != nil {
			return fmt.Errorf("scan memory renders: %w", err)
		}
		row := buckets.row(bucket, agent)
		r.BucketStartUtc, r.Agent = row.BucketStartUtc, row.Agent
		*row = r
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate memory renders: %w", err)
	}
	return nil
}

// memoryToolUsesColumns sums the tool calls; a search counts as followed by
// a read when the same session read an entry after it.
const memoryToolUsesColumns = `agent,
	SUM(tool = 'search'),
	SUM(tool = 'search' AND failed = 0 AND result_count = 0),
	SUM(tool = 'search' AND session_id <> '' AND EXISTS (
		SELECT 1 FROM memory_tool_uses r WHERE r.session_id = u.session_id AND r.agent = u.agent
		AND r.tool = 'read' AND r.id > u.id)),
	SUM(tool = 'read'),
	SUM(CASE WHEN tool = 'save' AND failed = 0 THEN result_count ELSE 0 END),
	SUM(failed)
	FROM memory_tool_uses u`

func (s *Analytics) addMemoryToolUses(
	ctx context.Context, filter analytics.OverviewFilter, bucketExpr string, buckets *memoryBuckets,
) error {
	where, args := memoryWhere(filter, "u.")
	query := "SELECT " + bucketExpr + " AS bucket, " + memoryToolUsesColumns + " WHERE " + where +
		" GROUP BY bucket, agent"
	rows, err := s.database.QueryContext(ctx, query, args...)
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
		row := buckets.row(bucket, agent)
		row.Searches, row.ZeroHitSearches, row.SearchesThenRead = searches, zeroHit, thenRead
		row.Reads, row.Saves, row.FailedCalls = reads, saves, failed
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate memory tool uses: %w", err)
	}
	return nil
}

// sortMemoryBucketKeys orders rows by bucket, then agent.
func sortMemoryBucketKeys(keys []memoryBucketKey) {
	slices.SortFunc(keys, func(a, b memoryBucketKey) int {
		if a.bucket != b.bucket {
			return cmp.Compare(a.bucket, b.bucket)
		}
		return strings.Compare(a.agent, b.agent)
	})
}
