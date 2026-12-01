package scanner

import (
	"testing"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

// TestDefaultScannersCoverAllTrackedKinds pins the built-in provider set:
// every kind with token tracking has a scanner, so the collector never
// dispatches into the empty fallback.
func TestDefaultScannersCoverAllTrackedKinds(t *testing.T) {
	scanners := DefaultScanners()
	for _, kind := range agentkind.WithTokenTracking {
		if _, ok := scanners[kind]; !ok {
			t.Fatalf("expected default scanners to cover %q", kind)
		}
	}
}
