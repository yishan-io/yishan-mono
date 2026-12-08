package codex

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

const codexUsageBody = `{"plan_type":"pro",
"rate_limit":{"primary_window":{"used_percent":7,"limit_window_seconds":18000,"reset_at":1796687483},
"secondary_window":{"used_percent":21.5,"limit_window_seconds":604800,"reset_at":1796925551}},
"credits":{"has_credits":true,"unlimited":false,"balance":"12.5"}}`

func newTestPoller(t *testing.T, status int, body string, auth Auth) *usagePoller {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer token-1" || r.Header.Get("chatgpt-account-id") != "acct-1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	poller := NewUsagePoller(auth).(*usagePoller)
	poller.url = server.URL
	return poller
}

func signedIn(context.Context) (string, string, error) { return "token-1", "acct-1", nil }

func TestUsagePoller_Poll(t *testing.T) {
	now := time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	reading := newTestPoller(t, http.StatusOK, codexUsageBody, signedIn).Poll(context.Background(), now)

	if reading.Status != subscriptionusage.StatusOK || reading.Plan != "pro" ||
		reading.Source != subscriptionusage.SourceCodexUsageAPI {
		t.Fatalf("reading = %+v", reading)
	}
	want := []subscriptionusage.Window{
		{
			Kind:            subscriptionusage.WindowSession,
			UsedPercent:     7,
			DurationMinutes: 300,
			ResetsAt:        subscriptionusage.FormatTime(time.Unix(1796687483, 0)),
		},
		{
			Kind:            subscriptionusage.WindowWeekly,
			UsedPercent:     21.5,
			DurationMinutes: 10080,
			ResetsAt:        subscriptionusage.FormatTime(time.Unix(1796925551, 0)),
		},
	}
	if len(reading.Windows) != 2 || reading.Windows[0] != want[0] || reading.Windows[1] != want[1] {
		t.Errorf("windows = %+v, want %+v", reading.Windows, want)
	}
	if reading.Credits == nil || *reading.Credits != (subscriptionusage.Credits{HasCredits: true, Balance: "12.5"}) {
		t.Errorf("credits = %+v", reading.Credits)
	}
}

func TestUsagePoller_Failures(t *testing.T) {
	tests := []struct {
		name   string
		status int
		body   string
		auth   Auth
		want   subscriptionusage.Status
	}{
		{"not signed in", http.StatusOK, codexUsageBody, func(context.Context) (string, string, error) {
			return "", "", ErrNotSignedIn
		}, subscriptionusage.StatusNotSignedIn},
		{"sign-in fails", http.StatusOK, codexUsageBody, func(context.Context) (string, string, error) {
			return "", "", errors.New("refresh failed")
		}, subscriptionusage.StatusFailed},
		{"rate limited", http.StatusTooManyRequests, "", signedIn, subscriptionusage.StatusFailed},
		{"unknown body", http.StatusOK, `{"plan_type":"pro"}`, signedIn, subscriptionusage.StatusFailed},
		{
			"plan without limits",
			http.StatusOK,
			`{"plan_type":"free","rate_limit":{}}`,
			signedIn,
			subscriptionusage.StatusUnavailable,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			reading := newTestPoller(t, test.status, test.body, test.auth).Poll(context.Background(), time.Now())
			if reading.Status != test.want || len(reading.Windows) != 0 || reading.Message == "" {
				t.Errorf("reading = %+v, want status %s without windows, with a message", reading, test.want)
			}
		})
	}
}
