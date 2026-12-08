package claude

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// realUsageText is Claude Code 2.1.339's /usage text, trimmed.
const realUsageText = `You are currently using your subscription to power your Claude Code usage

Current session: 9% used · resets Dec 8 at 5:40pm (Pacific/Auckland)
Current week (all models): 0% used · resets Dec 15 at 3pm (Pacific/Auckland)
Current week (Fable): 12.5% used · resets Dec 15 at 3pm (Pacific/Auckland)

What's contributing to your usage?
Last 24h · 1983 requests · 23 sessions
  65%  Start fresh when you switch tasks · run /clear`

func mustZone(t *testing.T, name string) *time.Location {
	t.Helper()
	location, err := time.LoadLocation(name)
	if err != nil {
		t.Fatalf("load %s: %v", name, err)
	}
	return location
}

func TestParseUsageText_ReadsEveryWindow(t *testing.T) {
	auckland := mustZone(t, "Pacific/Auckland")
	now := time.Date(2026, 12, 8, 15, 0, 0, 0, auckland)

	windows := parseUsageText(realUsageText, now)

	want := []subscriptionusage.Window{
		{
			Kind:            subscriptionusage.WindowSession,
			UsedPercent:     9,
			DurationMinutes: subscriptionusage.SessionWindowMinutes,
			ResetsAt:        subscriptionusage.FormatTime(time.Date(2026, 12, 8, 17, 40, 0, 0, auckland)),
		},
		{
			Kind:            subscriptionusage.WindowWeekly,
			UsedPercent:     0,
			DurationMinutes: subscriptionusage.WeeklyWindowMinutes,
			ResetsAt:        subscriptionusage.FormatTime(time.Date(2026, 12, 15, 15, 0, 0, 0, auckland)),
		},
		{
			Kind:            subscriptionusage.WindowWeekly,
			Model:           "Fable",
			UsedPercent:     12.5,
			DurationMinutes: subscriptionusage.WeeklyWindowMinutes,
			ResetsAt:        subscriptionusage.FormatTime(time.Date(2026, 12, 15, 15, 0, 0, 0, auckland)),
		},
	}
	if len(windows) != len(want) {
		t.Fatalf("windows = %+v, want %+v", windows, want)
	}
	for i := range want {
		if windows[i] != want[i] {
			t.Errorf("window %d = %+v, want %+v", i, windows[i], want[i])
		}
	}
}

func TestParseUsageText_NoWindows(t *testing.T) {
	text := "You are using an API key. /usage shows subscription limits only."
	if windows := parseUsageText(text, time.Now()); len(windows) != 0 {
		t.Fatalf("windows = %+v, want none", windows)
	}
}

func TestParseResetTime(t *testing.T) {
	auckland := mustZone(t, "Pacific/Auckland")
	now := time.Date(2026, 12, 30, 10, 0, 0, 0, auckland)
	tests := []struct {
		name string
		text string
		want time.Time
	}{
		{"date and minutes", "Dec 31 at 5:40pm (Pacific/Auckland)", time.Date(2026, 12, 31, 17, 40, 0, 0, auckland)},
		{"date and hour", "Dec 31 at 3pm (Pacific/Auckland)", time.Date(2026, 12, 31, 15, 0, 0, 0, auckland)},
		{"next year", "Jan 4 at 9am (Pacific/Auckland)", time.Date(2027, 1, 4, 9, 0, 0, 0, auckland)},
		{"time today", "11:30am (Pacific/Auckland)", time.Date(2026, 12, 30, 11, 30, 0, 0, auckland)},
		{"time tomorrow", "9am (Pacific/Auckland)", time.Date(2026, 12, 31, 9, 0, 0, 0, auckland)},
		{"just passed stays", "Dec 30 at 9am (Pacific/Auckland)", time.Date(2026, 12, 30, 9, 0, 0, 0, auckland)},
		{"unknown form", "in 3 hours", time.Time{}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := parseResetTime(test.text, now); !got.Equal(test.want) {
				t.Errorf("parseResetTime(%q) = %v, want %v", test.text, got, test.want)
			}
		})
	}
}
