package service

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

const testWait = 2 * time.Second

// scanCountingCollector returns a collector whose test agent scanner counts
// scans and signals each start, using a short debounce.
func scanCountingCollector(t *testing.T, debounce time.Duration) (*Collector, *atomic.Int32) {
	t.Helper()
	collector := newTestCollector(t, &stubHourlyUsageRepository{})
	var scans atomic.Int32
	inner := collector.scanners[testAgentKind]
	collector.scanners[testAgentKind] = func(
		ctx context.Context,
		in scanner.ScanInput,
	) ([]tokenusage.HourlyUsageRow, error) {
		scans.Add(1)
		return inner(ctx, in)
	}
	collector.mu.Lock()
	collector.debounce = debounce
	collector.mu.Unlock()
	return collector, &scans
}

func waitForScans(t *testing.T, scans *atomic.Int32, want int32) {
	t.Helper()
	deadline := time.Now().Add(testWait)
	for scans.Load() < want {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %d scans, got %d", want, scans.Load())
		}
		time.Sleep(time.Millisecond)
	}
}

// TestTriggerBurstRunsOneDebouncedScan covers the debounce contract: a burst
// of triggers causes one scan, and an unknown agent kind is ignored.
func TestTriggerBurstRunsOneDebouncedScan(t *testing.T) {
	collector, scans := scanCountingCollector(t, 30*time.Millisecond)

	for range 5 {
		collector.Trigger(testAgentKind, "test")
	}
	collector.Trigger("not-an-agent", "test")
	if scans.Load() != 0 {
		t.Fatal("expected the scan to wait for the debounce window")
	}

	waitForScans(t, scans, 1)
	time.Sleep(100 * time.Millisecond)
	if got := scans.Load(); got != 1 {
		t.Fatalf("expected exactly one scan for the burst, got %d", got)
	}
	if len(collector.agents) != 1 {
		t.Fatalf("expected unknown agent kind to be ignored, got %#v", collector.agents)
	}
}

// TestTriggerWhileRunningCausesOneFollowUpScan covers the rerun contract.
func TestTriggerWhileRunningCausesOneFollowUpScan(t *testing.T) {
	collector, scans := scanCountingCollector(t, 10*time.Millisecond)
	collector.mu.Lock()
	collector.stateLocked(testAgentKind).running = true
	collector.mu.Unlock()

	collector.Trigger(testAgentKind, "test")
	collector.Trigger(testAgentKind, "test")
	collector.finishScan(testAgentKind, true)

	waitForScans(t, scans, 1)
	time.Sleep(100 * time.Millisecond)
	if got := scans.Load(); got != 1 {
		t.Fatalf("expected exactly one follow-up scan, got %d", got)
	}
}

// TestStartupScanRunsAfterDelay covers the startup scan.
func TestStartupScanRunsAfterDelay(t *testing.T) {
	collector, scans := scanCountingCollector(t, time.Hour)
	collector.mu.Lock()
	collector.startupDelay = 10 * time.Millisecond
	collector.mu.Unlock()

	collector.StartStartupScan()

	waitForScans(t, scans, 1)
}
