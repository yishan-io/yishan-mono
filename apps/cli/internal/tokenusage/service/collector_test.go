package service

import (
	"testing"

	"yishan/apps/cli/internal/tokenusage"
)

// TestCloseStopsLoopAndRejectsNewWork covers the shutdown exit criterion:
// after Close the loop goroutine has exited and new work is rejected.
func TestCloseStopsLoopAndRejectsNewWork(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.Trigger(testAgentKind, "test")

	collector.Close()

	select {
	case <-collector.done:
	default:
		t.Fatal("expected done to be closed")
	}
	collector.loopDone.Wait() // returns immediately only when the loop exited

	// Work after Close is a no-op and must not schedule scans.
	collector.agents = map[string]*agentState{}
	collector.Trigger(testAgentKind, "test")
	collector.RequestRecentRecoveryScan("test")
	collector.SyncNow("test")
	collector.StartStartupScan()
	if len(collector.agents) != 0 {
		t.Fatalf("expected no scheduling after Close, got %#v", collector.agents)
	}
}

// TestCloseIsIdempotent covers repeated Close calls: the second call must not
// panic or double-close channels.
func TestCloseIsIdempotent(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.Close()
	collector.Close()
}

// TestSyncNowSkipsRunningAgents covers SyncNow's skip rule: an agent with a
// running scan is not started a second time.
func TestSyncNowSkipsRunningAgents(t *testing.T) {
	repo := &countingHourlyUsageRepository{
		stubHourlyUsageRepository: stubHourlyUsageRepository{state: tokenusage.HourlyUsageSyncState{}},
	}
	collector := newTestCollector(t, repo)
	for _, kind := range tokenUsageScannableAgentKinds {
		collector.stateLocked(kind).running = true
	}

	collector.SyncNow("test")

	if repo.replaceCalls != 0 {
		t.Fatalf("expected no scan for running agents, got %d replace calls", repo.replaceCalls)
	}
}
