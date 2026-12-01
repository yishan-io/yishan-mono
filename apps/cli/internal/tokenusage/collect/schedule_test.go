package collect

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

const testWait = 2 * time.Second

// settleWindow is how long to watch for an extra scan after the expected one:
// a duplicate would fire within one debounce, so three debounces is ample.
func settleWindow(debounce time.Duration) time.Duration { return 3 * debounce }

// scanCountingCollector returns a collector whose test agent scanner counts
// scans and signals each start, using a short debounce.
func scanCountingCollector(t *testing.T, debounce time.Duration) (*Collector, *atomic.Int32) {
	t.Helper()
	collector := newTestCollector(t, &stubStore{})
	var scans atomic.Int32
	inner := collector.scanners[testAgentKind]
	collector.scanners[testAgentKind] = func(
		ctx context.Context,
		in scanner.Input,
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
	time.Sleep(settleWindow(30 * time.Millisecond))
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
	time.Sleep(settleWindow(10 * time.Millisecond))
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

// TestScansForDifferentAgentsRunConcurrently covers parallel scans: two agent
// kinds due together must both be scanning before either is released.
func TestScansForDifferentAgentsRunConcurrently(t *testing.T) {
	collector := newTestCollector(t, &stubStore{})
	kinds := []string{agentkind.Pi, agentkind.Codex}
	started := make(chan string, len(kinds))
	release := make(chan struct{})
	for _, kind := range kinds {
		collector.scanners[kind] = func(context.Context, scanner.Input) ([]tokenusage.HourlyUsageRow, error) {
			started <- kind
			<-release
			return []tokenusage.HourlyUsageRow{}, nil
		}
	}
	var released bool
	releaseAll := func() {
		if !released {
			released = true
			close(release)
		}
	}
	t.Cleanup(releaseAll)

	collector.mu.Lock()
	for _, kind := range kinds {
		collector.scheduleLocked(kind, time.Now(), "test")
	}
	collector.mu.Unlock()
	collector.wakeLoop()

	for range kinds {
		select {
		case <-started:
		case <-time.After(testWait):
			t.Fatal("expected both agent scans to be running at the same time")
		}
	}
	releaseAll()
}
