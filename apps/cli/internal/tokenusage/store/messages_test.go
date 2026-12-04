package store

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/tokenusage"
)

func messageUsage(sessionID, entryID string, hour int64, cost int64, source tokenusage.CostSource) MessageUsage {
	return MessageUsage{SessionID: sessionID, EntryID: entryID, Row: tokenusage.HourlyUsageRow{
		ProjectID: "p1", WorkspaceID: "w1", AgentKind: "ys", Model: "flash", ModelNormalized: "flash",
		BucketStartHourUTC: hour, InputTokens: 10, OutputTokens: 5, TotalTokens: 15,
		TotalCostMicrosUSD: cost, CostSource: source, EventCount: 1, TurnCount: 1, ToolCallCount: 2,
		AttributionConfidence: tokenusage.AttributionExact, ScannerSourceKind: tokenusage.SourceKindAPI,
	}}
}

func TestRecordMessage_AddsEachMessageOnceAndCountsSessionsPerHour(t *testing.T) {
	store, _ := openMigratedStore(t)
	hour := time.Now().UTC().Truncate(time.Hour).UnixMilli()
	if err := store.RecordMessages(t.Context(), []MessageUsage{
		messageUsage("s1", "e1", hour, 100, tokenusage.CostSourceDirect),
		messageUsage("s1", "e1", hour, 100, tokenusage.CostSourceDirect), // the same entry twice in a batch
		messageUsage("s1", "e2", hour, 100, tokenusage.CostSourceDirect),
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.RecordMessages(t.Context(), []MessageUsage{
		messageUsage("s1", "e2", hour, 100, tokenusage.CostSourceDirect), // recorded by an earlier batch
		messageUsage("s2", "e1", hour, 0, tokenusage.CostSourceUnknown),
	}); err != nil {
		t.Fatal(err)
	}
	rows := listAllHourlyRows(t, store)
	if len(rows) != 1 {
		t.Fatalf("rows = %+v", rows)
	}
	row := rows[0]
	if row.TotalTokens != 45 || row.TotalCostMicrosUSD != 200 || row.EventCount != 3 || row.SessionCount != 2 ||
		row.TurnCount != 3 || row.ToolCallCount != 6 || row.CostSource != tokenusage.CostSourceUnknown {
		t.Fatalf("row = %+v", row)
	}
}

func TestRecordMessage_KeepsADirectCostDirect(t *testing.T) {
	store, _ := openMigratedStore(t)
	hour := time.Now().UTC().Truncate(time.Hour).UnixMilli()
	for _, entryID := range []string{"e1", "e2"} {
		if err := store.RecordMessages(
			t.Context(), []MessageUsage{messageUsage("s1", entryID, hour, 100, tokenusage.CostSourceDirect)},
		); err != nil {
			t.Fatal(err)
		}
	}
	if row := listAllHourlyRows(t, store)[0]; row.CostSource != tokenusage.CostSourceDirect || row.SessionCount != 1 {
		t.Fatalf("row = %+v", row)
	}
}

func TestPruneMessages_ForgetsOnlyExpiredMessages(t *testing.T) {
	store, database := openMigratedStore(t)
	now := time.Now().UTC()
	old := now.Add(-tokenusage.RetentionWindow - time.Hour).Truncate(time.Hour).UnixMilli()
	recent := now.Truncate(time.Hour).UnixMilli()
	if err := store.RecordMessages(t.Context(), []MessageUsage{
		messageUsage("s1", "old", old, 0, tokenusage.CostSourceUnknown),
		messageUsage("s1", "new", recent, 0, tokenusage.CostSourceUnknown),
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.PruneMessages(t.Context(), now); err != nil {
		t.Fatal(err)
	}
	var kept string
	if err := database.QueryRow(`SELECT group_concat(entry_id) FROM token_usage_messages`).Scan(&kept); err != nil {
		t.Fatal(err)
	}
	if kept != "new" {
		t.Fatalf("kept = %q", kept)
	}
}
