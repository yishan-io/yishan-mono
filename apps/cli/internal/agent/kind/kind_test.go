package kind

import (
	"slices"
	"testing"
)

func TestPiHasActiveTokenScanner(t *testing.T) {
	t.Parallel()

	if !slices.Contains(WithTokenTracking, Pi) {
		t.Fatalf("expected %q in WithTokenTracking", Pi)
	}
}
