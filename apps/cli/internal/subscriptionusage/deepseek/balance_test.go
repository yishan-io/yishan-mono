package deepseek

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

const balanceBody = `{"is_available":true,"balance_infos":[
{"currency":"CNY","total_balance":"110.00","granted_balance":"10.00","topped_up_balance":"100.00"}]}`

var pollAt = time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)

func newTestPoller(t *testing.T, status int, body string, key Key) *balancePoller {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk-1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	poller := NewBalancePoller(key).(*balancePoller)
	poller.url = server.URL
	return poller
}

func configured(context.Context) (string, error) { return "sk-1", nil }

func TestBalancePoller_Poll(t *testing.T) {
	reading := newTestPoller(t, http.StatusOK, balanceBody, configured).Poll(context.Background(), pollAt)

	if reading.Status != subscriptionusage.StatusOK || reading.Family != subscriptionusage.FamilyDeepSeek ||
		reading.Source != subscriptionusage.SourceDeepSeekBalanceAPI || reading.Balance == nil {
		t.Fatalf("reading = %+v", reading)
	}
	want := subscriptionusage.CurrencyBalance{Currency: "CNY", Total: "110.00", Granted: "10.00", ToppedUp: "100.00"}
	if !reading.Balance.Available || len(reading.Balance.Currencies) != 1 || reading.Balance.Currencies[0] != want {
		t.Errorf("balance = %+v, want available with %+v", reading.Balance, want)
	}
}

func TestBalancePoller_Unavailable(t *testing.T) {
	body := `{"is_available":false,"balance_infos":[]}`
	reading := newTestPoller(t, http.StatusOK, body, configured).Poll(context.Background(), pollAt)
	if reading.Status != subscriptionusage.StatusOK || reading.Balance == nil || reading.Balance.Available {
		t.Errorf("reading = %+v, want an unavailable balance", reading)
	}
}

func TestBalancePoller_NoKey(t *testing.T) {
	noKey := func(context.Context) (string, error) { return "", ErrNoKey }
	reading := NewBalancePoller(noKey).Poll(context.Background(), pollAt)
	if reading.Status != subscriptionusage.StatusNotConfigured || reading.Balance != nil {
		t.Errorf("reading = %+v, want not configured", reading)
	}
}

func TestBalancePoller_Failures(t *testing.T) {
	tests := []struct {
		name    string
		status  int
		body    string
		key     Key
		message string
	}{
		{"rejected key", http.StatusOK, balanceBody,
			func(context.Context) (string, error) { return "sk-bad", nil }, "DeepSeek rejected the API key"},
		{"rate limited", http.StatusTooManyRequests, "", configured, "DeepSeek is rate limiting balance checks"},
		{"unreadable", http.StatusOK, `{"balance_infos":[]}`, configured,
			"DeepSeek balance answered in a form this version cannot read"},
		{"key error", http.StatusOK, balanceBody,
			func(context.Context) (string, error) { return "", errors.New("boom") }, "DeepSeek API key: boom"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			reading := newTestPoller(t, test.status, test.body, test.key).Poll(context.Background(), pollAt)
			if reading.Status != subscriptionusage.StatusFailed || reading.Message != test.message ||
				reading.Balance != nil {
				t.Errorf("reading = %+v, want failed with %q", reading, test.message)
			}
		})
	}
}
