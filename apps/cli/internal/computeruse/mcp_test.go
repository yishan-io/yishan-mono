package computeruse

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"
)

func TestTurnEnded_RunsTheInstalledBinary(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the fake binary is a shell script")
	}
	service, installer := newTestService(t)
	binary := fakeInstall(t, installer)

	service.TurnEnded(context.Background())

	calls, err := os.ReadFile(binary + ".calls")
	if err != nil || strings.TrimSpace(string(calls)) != "turn-ended" {
		t.Fatalf("calls = %q, %v; want turn-ended", calls, err)
	}
}

func TestTurnEnded_WithoutInstallDoesNothing(t *testing.T) {
	service, _ := newTestService(t)
	service.TurnEnded(context.Background())
	var none *Service
	none.TurnEnded(context.Background())
}
