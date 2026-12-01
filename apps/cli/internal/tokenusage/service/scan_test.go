package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

var errTestScanFailure = errors.New("test scan failure")

func TestRecentScanStartUnixMilliUsesBootstrapWhenNeverSynced(t *testing.T) {
	t.Parallel()

	collector := &Collector{repo: &stubHourlyUsageRepository{state: tokenusage.HourlyUsageSyncState{}}}
	if got := collector.recentScanStartUnixMilli(); got != 0 {
		t.Fatalf("expected bootstrap scan start 0, got %d", got)
	}
}

func TestRecentScanStartUnixMilliUsesLastSuccessfulSyncOverlap(t *testing.T) {
	t.Parallel()

	lastSuccessfulSyncAt := time.Date(2026, time.June, 3, 12, 0, 0, 0, time.UTC).UnixMilli()
	collector := &Collector{
		repo: &stubHourlyUsageRepository{
			state: tokenusage.HourlyUsageSyncState{LastSuccessfulSyncAt: lastSuccessfulSyncAt},
		},
	}

	got := collector.recentScanStartUnixMilli()
	want := time.UnixMilli(lastSuccessfulSyncAt).UTC().Add(-tokenUsageScanOverlap).UnixMilli()
	if got != want {
		t.Fatalf("expected scan start %d, got %d", want, got)
	}
}

func TestResolveScanStartUnixMilliUsesRecoveryWindowWhenEarlier(t *testing.T) {
	t.Parallel()

	lastSuccessfulSyncAt := time.Date(2026, time.June, 3, 12, 0, 0, 0, time.UTC).UnixMilli()
	recoverySinceUnixMilli := time.Date(2026, time.May, 30, 12, 0, 0, 0, time.UTC).UnixMilli()
	collector := &Collector{
		repo: &stubHourlyUsageRepository{
			state: tokenusage.HourlyUsageSyncState{LastSuccessfulSyncAt: lastSuccessfulSyncAt},
		},
		agents: map[string]*agentState{"opencode": {recoverySince: recoverySinceUnixMilli}},
	}

	got := collector.resolveScanStartUnixMilli("opencode")
	if got != recoverySinceUnixMilli {
		t.Fatalf("expected recovery scan start %d, got %d", recoverySinceUnixMilli, got)
	}
}

func TestResolveScanStartUnixMilliKeepsNormalWindowWhenRecoveryIsLater(t *testing.T) {
	t.Parallel()

	lastSuccessfulSyncAt := time.Date(2026, time.June, 3, 12, 0, 0, 0, time.UTC).UnixMilli()
	normalScanStartUnixMilli := time.UnixMilli(lastSuccessfulSyncAt).UTC().Add(-tokenUsageScanOverlap).UnixMilli()
	recoverySinceUnixMilli := normalScanStartUnixMilli + int64(time.Hour)
	collector := &Collector{
		repo: &stubHourlyUsageRepository{
			state: tokenusage.HourlyUsageSyncState{LastSuccessfulSyncAt: lastSuccessfulSyncAt},
		},
		agents: map[string]*agentState{"opencode": {recoverySince: recoverySinceUnixMilli}},
	}

	got := collector.resolveScanStartUnixMilli("opencode")
	if got != normalScanStartUnixMilli {
		t.Fatalf("expected normal scan start %d, got %d", normalScanStartUnixMilli, got)
	}
}

// TestRunScanReplacesRowsIdempotently covers the duplicate-input exit
// criterion at the collection level: re-scanning the same input replaces the
// agent's rows wholesale instead of accumulating (the DB replace is the dedup
// mechanism). testAgentKind's scanner is stubbed to return no rows.
func TestRunScanReplacesRowsIdempotently(t *testing.T) {
	repo := &countingHourlyUsageRepository{
		stubHourlyUsageRepository: stubHourlyUsageRepository{state: tokenusage.HourlyUsageSyncState{}},
	}
	collector := newTestCollector(t, repo)

	collector.runScan(testAgentKind, "test")
	collector.runScan(testAgentKind, "test")

	if repo.replaceCalls != 2 {
		t.Fatalf("expected 2 replace calls (one per scan), got %d", repo.replaceCalls)
	}
	if len(repo.lastRows) != 0 {
		t.Fatalf("expected empty replacement rows for the empty stub scan, got %d", len(repo.lastRows))
	}
}

// TestRunScanRetriesAfterTransientFailure covers the retry exit criterion: a
// failed replace leaves the agent free for the next trigger (no in-flight or
// rerun residue) so the next runScan retries the same window.
func TestRunScanRetriesAfterTransientFailure(t *testing.T) {
	repo := &failingReplaceRepository{failuresRemaining: 1}
	collector := newTestCollector(t, repo)

	collector.runScan(testAgentKind, "test")
	collector.runScan(testAgentKind, "test")

	if repo.replaceCalls != 2 {
		t.Fatalf("expected 2 replace calls (first fails, second retries), got %d", repo.replaceCalls)
	}
	if st := collector.agents[testAgentKind]; st.running || st.rerun {
		t.Fatalf("expected no running or rerun residue after the retry, got %#v", st)
	}
}

// TestRunScanCoalescesTriggerIntoRerun covers the concurrent-trigger exit
// criterion: a trigger arriving while the scan is running marks rerun instead
// of starting a second scan, and finishScan schedules exactly one follow-up.
func TestRunScanCoalescesTriggerIntoRerun(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.beginScan(testAgentKind)
	collector.Trigger(testAgentKind, "test")
	collector.Trigger(testAgentKind, "test")
	st := collector.agents[testAgentKind]
	if !st.rerun || !st.due.IsZero() {
		t.Fatalf("expected running trigger to mark rerun without scheduling, got %#v", st)
	}
	collector.finishScan(testAgentKind, true)
	if st.running || st.rerun || st.due.IsZero() {
		t.Fatalf("expected one scheduled follow-up scan, got %#v", st)
	}
}

// TestRunScanUsesRegisteredCustomScanner covers the registration contract:
// a scanner registered for an agent kind is dispatched by the collector
// instead of the built-in provider set.
func TestRunScanUsesRegisteredCustomScanner(t *testing.T) {
	repo := &countingHourlyUsageRepository{
		stubHourlyUsageRepository: stubHourlyUsageRepository{state: tokenusage.HourlyUsageSyncState{}},
	}
	scanners := scanner.Scanners{
		"custom-kind": func(context.Context, scanner.ScanInput) ([]tokenusage.HourlyUsageRow, error) {
			return []tokenusage.HourlyUsageRow{{AgentKind: "custom-kind"}}, nil
		},
	}
	collector := newTestCollector(t, repo)
	collector.scanners = scanners

	collector.runScan("custom-kind", "test")

	if repo.replaceCalls != 1 {
		t.Fatalf("expected 1 replace call for registered scanner, got %d", repo.replaceCalls)
	}
	if len(repo.lastRows) != 1 || repo.lastRows[0].AgentKind != "custom-kind" {
		t.Fatalf("expected custom scanner rows to reach the repository, got %#v", repo.lastRows)
	}
}

// TestRunScanUnregisteredKindReturnsEmpty covers the dispatch fallback: an
// agent kind with no registered scanner produces an empty result instead of
// failing or dispatching into a built-in provider.
func TestRunScanUnregisteredKindReturnsEmpty(t *testing.T) {
	repo := &countingHourlyUsageRepository{
		stubHourlyUsageRepository: stubHourlyUsageRepository{state: tokenusage.HourlyUsageSyncState{}},
	}
	collector := newTestCollector(t, repo)
	collector.scanners = scanner.Scanners{}

	collector.runScan("not-registered", "test")

	if repo.replaceCalls != 1 {
		t.Fatalf("expected 1 replace call with empty rows, got %d", repo.replaceCalls)
	}
	if len(repo.lastRows) != 0 {
		t.Fatalf("expected empty rows for unregistered kind, got %#v", repo.lastRows)
	}
}
