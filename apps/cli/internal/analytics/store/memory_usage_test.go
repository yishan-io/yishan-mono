package store

import (
	"database/sql"
	"slices"
	"testing"
	"time"

	"yishan/apps/cli/internal/analytics"
)

func insertMemoryRender(t *testing.T, database *sql.DB, at time.Time, session, agent, project string, tokens int) {
	t.Helper()
	_, err := database.Exec(`INSERT INTO memory_renders (at, session_id, agent, project_id, budget_chars,
		total_chars, total_tokens, pinned_tokens, user_tokens, project_tokens, entries_full, entries_listed,
		entries_omitted) VALUES (?, ?, ?, ?, 8000, ?, ?, 0, ?, ?, 1, 2, 3)`,
		at.UnixMilli(), session, agent, project, tokens*4, tokens, tokens/2, tokens-tokens/2)
	if err != nil {
		t.Fatalf("insert render: %v", err)
	}
}

func insertMemoryToolUse(t *testing.T, database *sql.DB, at time.Time, session, agent, tool string, results int,
	failed bool) {
	t.Helper()
	_, err := database.Exec(`INSERT INTO memory_tool_uses (at, session_id, agent, project_id, tool, result_count,
		failed) VALUES (?, ?, ?, 'p1', ?, ?, ?)`, at.UnixMilli(), session, agent, tool, results, failed)
	if err != nil {
		t.Fatalf("insert tool use: %v", err)
	}
}

func TestAnalyticsStore_MemoryUsageByWeekAndAgent(t *testing.T) {
	database := openAnalyticsTestDB(t)
	// analyticsTestNow is Friday 2026-11-20; its week starts Monday 2026-11-16.
	thisWeek := analyticsTestNow.Add(-24 * time.Hour)
	lastWeek := analyticsTestNow.Add(-7 * 24 * time.Hour)
	insertMemoryRender(t, database, thisWeek, "s1", "ys", "p1", 100)
	insertMemoryRender(t, database, thisWeek, "c1", "claude", "p1", 300)
	insertMemoryRender(t, database, thisWeek.Add(time.Hour), "c1", "claude", "p1", 300) // a compact
	insertMemoryRender(t, database, lastWeek, "s0", "ys", "p2", 50)
	insertMemoryToolUse(t, database, thisWeek, "s1", "ys", "search", 0, false)
	insertMemoryToolUse(t, database, thisWeek, "s1", "ys", "search", 3, false)
	insertMemoryToolUse(t, database, thisWeek, "s1", "ys", "read", 1, false)
	insertMemoryToolUse(t, database, thisWeek, "s1", "ys", "search", 0, true)
	insertMemoryToolUse(t, database, thisWeek, "s1", "ys", "save", 1, false)
	insertMemoryToolUse(t, database, thisWeek, "s1", "extraction", "save", 2, false)

	store := NewAnalytics(database)
	result, err := store.GetMemoryUsage(t.Context(), analyticsFilter(30), analytics.OverviewGranularityWeek)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Buckets) != 4 {
		t.Fatalf("weeks = %+v", result.Buckets)
	}
	if w := result.Buckets[0]; w.BucketStartUtc != "2026-11-09T00:00:00Z" || w.Agent != "ys" || w.Renders != 1 {
		t.Fatalf("last week = %+v", w)
	}
	claude, extraction, ys := result.Buckets[1], result.Buckets[2], result.Buckets[3]
	if claude.BucketStartUtc != "2026-11-16T00:00:00Z" || claude.Agent != "claude" || claude.Renders != 2 ||
		claude.Sessions != 1 || claude.InjectedTokens != 600 || claude.EntriesShown != 6 ||
		claude.EntriesOmitted != 6 {
		t.Fatalf("claude = %+v", claude)
	}
	if extraction.Agent != "extraction" || extraction.Saves != 2 || extraction.Renders != 0 {
		t.Fatalf("extraction = %+v", extraction)
	}
	want := analytics.OverviewMemoryBucket{
		BucketStartUtc: "2026-11-16T00:00:00Z", Agent: "ys", Renders: 1, Sessions: 1, InjectedTokens: 100,
		UserTokens: 50, ProjectTokens: 50, EntriesShown: 3, EntriesOmitted: 3, Searches: 3, ZeroHitSearches: 1,
		SearchesThenRead: 2, Reads: 1, Saves: 1, FailedCalls: 1,
	}
	if ys != want {
		t.Fatalf("ys = %+v\nwant %+v", ys, want)
	}

	project, err := store.GetMemoryUsage(t.Context(), analytics.OverviewFilter{
		Since: analyticsTestNow.Add(-30 * 24 * time.Hour), Until: analyticsTestNow, ProjectID: "p2",
	}, analytics.OverviewGranularityWeek)
	if err != nil || len(project.Buckets) != 1 || project.Buckets[0].Renders != 1 {
		t.Fatalf("project p2 = %+v, %v", project, err)
	}
}

func TestAnalyticsStore_MemoryUsageByDay(t *testing.T) {
	database := openAnalyticsTestDB(t)
	insertMemoryRender(t, database, analyticsTestNow.Add(-24*time.Hour), "s1", "ys", "p1", 100)
	insertMemoryRender(t, database, analyticsTestNow.Add(-48*time.Hour), "s2", "ys", "p1", 100)
	insertMemoryToolUse(t, database, analyticsTestNow, "s3", "claude", "read", 1, false)

	result, err := NewAnalytics(database).GetMemoryUsage(t.Context(), analyticsFilter(7),
		analytics.OverviewGranularityDay)
	if err != nil {
		t.Fatal(err)
	}
	var starts []string
	for _, bucket := range result.Buckets {
		starts = append(starts, bucket.BucketStartUtc+" "+bucket.Agent)
	}
	want := []string{"2026-11-18T00:00:00Z ys", "2026-11-19T00:00:00Z ys", "2026-11-20T00:00:00Z claude"}
	if !slices.Equal(starts, want) {
		t.Fatalf("buckets = %v", starts)
	}
}

func TestAnalyticsStore_MemoryUsageEmpty(t *testing.T) {
	result, err := NewAnalytics(openAnalyticsTestDB(t)).GetMemoryUsage(t.Context(), analyticsFilter(7),
		analytics.OverviewGranularityWeek)
	if err != nil || result.Buckets == nil || len(result.Buckets) != 0 {
		t.Fatalf("result = %+v, %v", result, err)
	}
}
