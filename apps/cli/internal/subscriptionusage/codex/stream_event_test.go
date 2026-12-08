package codex

import (
	"encoding/json"
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

func decodeEvent(t *testing.T, text string) any {
	t.Helper()
	var data any
	if err := json.Unmarshal([]byte(text), &data); err != nil {
		t.Fatal(err)
	}
	return data
}

func TestParseStreamEvent_ProtocolWindows(t *testing.T) {
	at := time.Date(2026, 12, 8, 4, 0, 0, 0, time.UTC)
	// A real event (2026-12-08), on the Yishan agent's ChatGPT WebSocket.
	data := decodeEvent(t, `{"additional_rate_limits":null,"code_review_rate_limits":null,
		"credits":{"balance":"7.5","has_credits":true,"unlimited":false},"plan_type":"plus","promo":null,
		"rate_limits":{"allowed":true,"limit_reached":false,
		"primary":{"reset_after_seconds":600,"used_percent":12.5,"window_minutes":300},
		"secondary":{"reset_after_seconds":222664,"reset_at":1796925551,"used_percent":4,"window_minutes":10080}},
		"type":"codex.rate_limits"}`)

	reading, ok := ParseStreamEvent(data, at)
	if !ok || !reading.Partial || reading.Plan != "plus" || reading.Source != subscriptionusage.SourceAgentResponse {
		t.Fatalf("reading = %+v, ok=%v", reading, ok)
	}
	want := []subscriptionusage.Window{
		{
			Kind: subscriptionusage.WindowSession, UsedPercent: 12.5, DurationMinutes: 300,
			ResetsAt: subscriptionusage.FormatTime(at.Add(10 * time.Minute)),
		},
		{
			Kind: subscriptionusage.WindowWeekly, UsedPercent: 4, DurationMinutes: 10080,
			ResetsAt: subscriptionusage.FormatTime(time.Unix(1796925551, 0)),
		},
	}
	if len(reading.Windows) != 2 || reading.Windows[0] != want[0] || reading.Windows[1] != want[1] {
		t.Errorf("windows = %+v", reading.Windows)
	}
	if reading.Credits == nil || reading.Credits.Balance != "7.5" {
		t.Errorf("credits = %+v", reading.Credits)
	}
}

func TestParseStreamEvent_UsageEndpointSpelling(t *testing.T) {
	data := decodeEvent(t, `{"type":"codex.rate_limits","rate_limits":{
		"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1796925551}}}`)
	reading, ok := ParseStreamEvent(data, time.Now())
	if !ok || len(reading.Windows) != 1 || reading.Windows[0].DurationMinutes != 300 {
		t.Errorf("reading = %+v, ok=%v", reading, ok)
	}
}

func TestParseStreamEvent_Ignores(t *testing.T) {
	for _, text := range []string{
		`{"type":"response.output_text.delta","delta":"hi"}`,
		`{"type":"codex.rate_limits","plan_type":"plus","rate_limits":{"allowed":true,"limit_reached":false}}`,
		`"text"`,
	} {
		if reading, ok := ParseStreamEvent(decodeEvent(t, text), time.Now()); ok {
			t.Errorf("%s: read %+v", text, reading)
		}
	}
}
