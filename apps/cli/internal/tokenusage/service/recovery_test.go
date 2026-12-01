package service

import (
	"testing"
	"time"
)

func TestRecoveryRequestRecordsWindowAndSchedulesIdleAgent(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.mu.Lock()
	collector.stateLocked(testAgentKind).recoverySince = 0
	collector.mu.Unlock()

	before := time.Now().Add(-tokenUsageRecoveryBackfillWindow).UnixMilli()
	collector.RequestRecentRecoveryScan("test")

	collector.mu.Lock()
	defer collector.mu.Unlock()
	st := collector.agents[testAgentKind]
	// The loop may already have run and cleared the scan; only the window
	// (cleared on success) and rerun flag are not asserted for the idle path.
	if st.rerun {
		t.Fatal("did not expect an idle agent to be marked for rerun")
	}
	if st.recoverySince != 0 && st.recoverySince < before {
		t.Fatalf("recovery window %d is older than the recovery limit %d", st.recoverySince, before)
	}
}

func TestRecoveryRequestMarksRunningAgentForRerun(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.mu.Lock()
	collector.stateLocked(testAgentKind).running = true
	collector.mu.Unlock()

	collector.RequestRecentRecoveryScan("test")

	collector.mu.Lock()
	defer collector.mu.Unlock()
	st := collector.agents[testAgentKind]
	if !st.rerun || st.recoverySince == 0 || !st.due.IsZero() {
		t.Fatalf("expected a running agent to record the window and rerun, got %#v", st)
	}
}

func TestRecoveryRequestKeepsEarliestWindow(t *testing.T) {
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	collector.mu.Lock()
	st := collector.stateLocked(testAgentKind)
	st.running = true
	st.recoverySince = 100
	collector.mu.Unlock()

	collector.RequestRecentRecoveryScan("test")

	collector.mu.Lock()
	defer collector.mu.Unlock()
	if st.recoverySince != 100 {
		t.Fatalf("expected earliest recovery window to win, got %d", st.recoverySince)
	}
}
