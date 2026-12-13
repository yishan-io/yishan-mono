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

func TestUsagePoller_UnreadableLineKeepsKnownWindows(t *testing.T) {
	now := time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	text := "You are currently using your subscription to power your Claude Code usage\n\n" +
		"Current session: about a third used\n" +
		"Current week (all models): 52 of 100 used\n" +
		"Current week (Fable): 4% used"
	poller := &usagePoller{
		command: func() (string, []string, bool) { return "/bin/claude", nil, true },
		run: func(_ context.Context, _ string, args, _ []string) ([]byte, error) {
			if slices.Equal(args, authStatusArgs) {
				return []byte(`{}`), nil
			}
			return usageOutput(t, false, text), nil
		},
	}
	service := subscriptionusage.NewService(subscriptionusage.Deps{
		Pollers: map[subscriptionusage.Family]subscriptionusage.Poller{subscriptionusage.FamilyAnthropic: poller},
		Now:     func() time.Time { return now },
	})
	session := subscriptionusage.Window{Kind: subscriptionusage.WindowSession, UsedPercent: 35}
	weekly := subscriptionusage.Window{Kind: subscriptionusage.WindowWeekly, UsedPercent: 52}
	service.Record(subscriptionusage.Reading{
		Family: subscriptionusage.FamilyAnthropic, Source: subscriptionusage.SourceClaudeChat,
		Status: subscriptionusage.StatusOK, At: now.Add(-time.Hour),
		Windows: []subscriptionusage.Window{session, weekly},
	})

	result, err := service.Refresh(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	fable := subscriptionusage.Window{
		Kind: subscriptionusage.WindowWeekly, Model: "Fable", UsedPercent: 4,
		DurationMinutes: subscriptionusage.WeeklyWindowMinutes,
	}
	want := []subscriptionusage.Window{session, weekly, fable}
	if len(result.Snapshots) != 1 || !slices.Equal(result.Snapshots[0].Windows, want) {
		t.Errorf("snapshots = %+v, want windows %+v", result.Snapshots, want)
	}
}
