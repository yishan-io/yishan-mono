package claude

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

func usageOutput(t *testing.T, isError bool, result string) []byte {
	t.Helper()
	data, err := json.Marshal(map[string]any{"type": "result", "is_error": isError, "result": result})
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestUsagePoller_Poll(t *testing.T) {
	now := time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	tests := []struct {
		name        string
		installed   bool
		output      []byte
		runErr      error
		wantStatus  subscriptionusage.Status
		wantWindows int
	}{
		{"not installed", false, nil, nil, subscriptionusage.StatusUnavailable, 0},
		{"usage read", true, usageOutput(t, false, realUsageText), nil, subscriptionusage.StatusOK, 3},
		{"command failed", true, nil, errors.New("exit status 1"), subscriptionusage.StatusFailed, 0},
		{"not json", true, []byte("Error: unknown option"), nil, subscriptionusage.StatusFailed, 0},
		{"reported error", true, usageOutput(t, true, "Not logged in"), nil, subscriptionusage.StatusFailed, 0},
		{
			"api key",
			true,
			usageOutput(t, false, "You are using an API key"),
			nil,
			subscriptionusage.StatusUnavailable,
			0,
		},
		{
			"unreadable subscription text",
			true,
			usageOutput(
				t,
				false,
				"You are currently using your subscription\nSession: 4%",
			),
			nil,
			subscriptionusage.StatusFailed,
			0,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var gotArgs []string
			poller := &usagePoller{
				command: func() (string, []string, bool) { return "/bin/claude", nil, test.installed },
				run: func(_ context.Context, _ string, args, _ []string) ([]byte, error) {
					if slices.Equal(args, authStatusArgs) {
						return []byte(`{"loggedIn":true,"subscriptionType":"max","planTier":"max_5x"}`), nil
					}
					gotArgs = args
					return test.output, test.runErr
				},
			}
			reading := poller.Poll(context.Background(), now)
			if reading.Status != test.wantStatus || len(reading.Windows) != test.wantWindows {
				t.Fatalf("reading = %+v, want status %s with %d windows", reading, test.wantStatus, test.wantWindows)
			}
			if reading.Family != subscriptionusage.FamilyAnthropic ||
				reading.Source != subscriptionusage.SourceClaudeUsageCommand ||
				!reading.At.Equal(now) {
				t.Errorf("reading identity = %s/%s at %v", reading.Family, reading.Source, reading.At)
			}
			if wantPlan := map[bool]string{true: "max_5x"}[test.wantWindows > 0]; reading.Plan != wantPlan {
				t.Errorf("plan = %q, want %q", reading.Plan, wantPlan)
			}
			if test.installed && !slices.Contains(gotArgs, "--no-session-persistence") {
				t.Errorf("args %v keep the session", gotArgs)
			}
		})
	}
}
