package collection

import (
	"testing"
)

// TestTriggerSchedulesDebounceTimer covers the trigger path: a valid agent
// kind gets a debounce timer; an unknown kind is ignored.
func TestTriggerSchedulesDebounceTimer(t *testing.T) {
	collector := newTestCollector(&stubHourlyUsageRepository{})

	collector.Trigger(testAgentKind, "test")
	if _, ok := collector.timers[testAgentKind]; !ok {
		t.Fatal("expected a debounce timer for the test agent")
	}

	collector.Trigger("not-an-agent", "test")
	if len(collector.timers) != 1 {
		t.Fatalf("expected unknown agent kind to be ignored, got timers %#v", collector.timers)
	}
}

// TestTriggerCoalescesIntoRerunWhenInFlight covers concurrent triggers: a
// second trigger while the first scan is running must not schedule a second
// timer; it is coalesced into a single rerun request.
func TestTriggerCoalescesIntoRerunWhenInFlight(t *testing.T) {
	collector := newTestCollector(&stubHourlyUsageRepository{})
	collector.inFlight[testAgentKind] = true

	collector.Trigger(testAgentKind, "test")
	if _, ok := collector.timers[testAgentKind]; ok {
		t.Fatal("expected no new timer for in-flight agent")
	}
	if !collector.needsRerun[testAgentKind] {
		t.Fatal("expected in-flight agent to be marked for rerun")
	}
}

// TestTriggerIsNoOpAfterClose covers the shutdown exit criterion: triggers
// after Close must not schedule timers.
func TestTriggerIsNoOpAfterClose(t *testing.T) {
	collector := newTestCollector(&stubHourlyUsageRepository{})
	collector.Close()

	collector.Trigger(testAgentKind, "test")
	if _, ok := collector.timers[testAgentKind]; ok {
		t.Fatal("expected no timer after Close")
	}
}

// TestStartupScanIsOwnedByCollector covers the lifecycle contract: the
// startup timer is recorded in the collector and stopped by Close.
func TestStartupScanIsOwnedByCollector(t *testing.T) {
	collector := newTestCollector(&stubHourlyUsageRepository{})
	collector.StartStartupScan()

	collector.mu.Lock()
	startupTimer := collector.timers["startup"]
	collector.mu.Unlock()
	if startupTimer == nil {
		t.Fatal("expected startup timer registered")
	}

	collector.Close()
	if !collector.closed {
		t.Fatal("expected collector closed after Close")
	}
	if _, exists := collector.timers["startup"]; exists {
		t.Fatal("expected startup timer stopped by Close")
	}
}

// TestStartupScanAfterCloseStopsTimer covers the race: StartStartupScan
// racing a Close must not leave a live timer behind.
func TestStartupScanAfterCloseStopsTimer(t *testing.T) {
	collector := newTestCollector(&stubHourlyUsageRepository{})
	collector.Close()
	collector.StartStartupScan()

	if len(collector.timers) != 0 || collector.syncTimer != nil || collector.hourTimer != nil {
		t.Fatal("expected no timers after Close")
	}
}
