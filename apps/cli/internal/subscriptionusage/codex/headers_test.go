package codex

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

func TestParseResponseHeaders(t *testing.T) {
	at := time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	reading, ok := ParseResponseHeaders(map[string]string{
		"X-Codex-Primary-Used-Percent":          "12.5",
		"x-codex-primary-window-minutes":        "300",
		"x-codex-primary-reset-at":              "1796687483",
		"x-codex-secondary-used-percent":        "3",
		"x-codex-secondary-window-minutes":      "10080",
		"x-codex-secondary-reset-after-seconds": "3600",
		"x-codex-credits-has-credits":           "true",
		"x-codex-credits-unlimited":             "false",
		"x-codex-credits-balance":               "25",
		"content-type":                          "text/event-stream",
	}, at)
	if !ok {
		t.Fatal("no reading from Codex headers")
	}
	want := []subscriptionusage.Window{
		{
			Kind: subscriptionusage.WindowSession, UsedPercent: 12.5, DurationMinutes: 300,
			ResetsAt: subscriptionusage.FormatTime(time.Unix(1796687483, 0)),
		},
		{
			Kind:            subscriptionusage.WindowWeekly,
			UsedPercent:     3,
			DurationMinutes: 10080,
			ResetsAt:        subscriptionusage.FormatTime(at.Add(time.Hour)),
		},
	}
	if len(reading.Windows) != 2 || reading.Windows[0] != want[0] || reading.Windows[1] != want[1] {
		t.Errorf("windows = %+v, want %+v", reading.Windows, want)
	}
	if reading.Credits == nil || *reading.Credits != (subscriptionusage.Credits{HasCredits: true, Balance: "25"}) {
		t.Errorf("credits = %+v", reading.Credits)
	}
	if reading.Family != subscriptionusage.FamilyOpenAI || reading.Source != subscriptionusage.SourceAgentResponse ||
		reading.Status != subscriptionusage.StatusOK {
		t.Errorf("reading = %+v", reading)
	}
}

func TestParseResponseHeaders_WithoutLimits(t *testing.T) {
	for name, headers := range map[string]map[string]string{
		"other provider":     {"anthropic-ratelimit-requests-remaining": "10"},
		"unreadable percent": {"x-codex-primary-used-percent": "high"},
		"none":               nil,
	} {
		t.Run(name, func(t *testing.T) {
			if reading, ok := ParseResponseHeaders(headers, time.Now()); ok {
				t.Errorf("reading = %+v, want none", reading)
			}
		})
	}
}
