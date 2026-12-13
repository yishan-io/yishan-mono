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

	windows, unread := parseUsageText(realUsageText, now)
	if len(unread) != 0 {
		t.Errorf("unread = %q, want none", unread)
	}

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

func TestParseUsageText_LineForms(t *testing.T) {
	auckland := mustZone(t, "Pacific/Auckland")
	now := time.Date(2026, 12, 13, 13, 0, 0, 0, auckland)
	weeklyReset := subscriptionusage.FormatTime(time.Date(2026, 12, 15, 15, 0, 0, 0, auckland))
	session := subscriptionusage.Window{
		Kind: subscriptionusage.WindowSession, UsedPercent: 35, DurationMinutes: subscriptionusage.SessionWindowMinutes,
	}
	sessionWithReset := session
	sessionWithReset.ResetsAt = subscriptionusage.FormatTime(time.Date(2026, 12, 13, 13, 20, 0, 0, auckland))
	weekly := subscriptionusage.Window{
		Kind: subscriptionusage.WindowWeekly, UsedPercent: 52,
		DurationMinutes: subscriptionusage.WeeklyWindowMinutes, ResetsAt: weeklyReset,
	}
	fable := weekly
	fable.Model, fable.UsedPercent = "Fable", 0
	// The lines with a part before the reset time are from Claude Code 2.1.346.
	tests := []struct {
		name string
		line string
		want subscriptionusage.Window
	}{
		{
			"session with elapsed time",
			"Current session: 35% used · 4h 42m of 5h · resets Dec 13 at 1:20pm (Pacific/Auckland)",
			sessionWithReset,
		},
		{
			"week with elapsed days",
			"Current week (all models): 52% used · day 5 of 7 · resets Dec 15 at 3pm (Pacific/Auckland)",
			weekly,
		},
		{"model week", "Current week (Fable): 0% used · resets Dec 15 at 3pm (Pacific/Auckland)", fable},
		{
			"part after the reset time",
			"Current week (Fable): 0% used · resets Dec 15 at 3pm (Pacific/Auckland) · new",
			fable,
		},
		{"no reset time", "Current session: 35% used · 4h 42m of 5h", session},
		{"percentage only", "Current session: 35% used", session},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			windows, unread := parseUsageText(test.line, now)
			if len(unread) != 0 || len(windows) != 1 || windows[0] != test.want {
				t.Errorf("windows = %+v, unread = %q, want %+v", windows, unread, test.want)
			}
		})
	}
}

func TestParseUsageText_NoWindows(t *testing.T) {
	text := "You are using an API key. /usage shows subscription limits only."
	if windows, unread := parseUsageText(text, time.Now()); len(windows) != 0 || len(unread) != 0 {
		t.Fatalf("windows = %+v, unread = %q, want none", windows, unread)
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
