package codex

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// usageURL is ChatGPT's usage endpoint, the one the Codex clients read.
// It is undocumented, so a response it cannot read is a failed check, not an
// empty one.
const usageURL = "https://chatgpt.com/backend-api/wham/usage"

const (
	usageTimeout = 15 * time.Second
	// usageMaxBody bounds the response read; the real one is a few hundred bytes.
	usageMaxBody = 1 << 20
)

// ErrNotSignedIn is returned by Auth when the Yishan agent has no
// ChatGPT subscription sign-in.
var ErrNotSignedIn = errors.New("subscription usage: not signed in")

// Auth returns a current access token of the Yishan agent's ChatGPT
// sign-in, refreshed when needed, and its ChatGPT account id.
type Auth func(ctx context.Context) (accessToken, accountID string, err error)

// usagePoller reads the ChatGPT account's Codex usage with the Yishan
// agent's own sign-in; it never reads the Codex CLI's credentials.
type usagePoller struct {
	auth   Auth
	client *http.Client
	url    string
}

func NewUsagePoller(auth Auth) subscriptionusage.Poller {
	return &usagePoller{auth: auth, client: &http.Client{Timeout: usageTimeout}, url: usageURL}
}

// usageResponse is the part of the usage endpoint's answer this reads.
type usageResponse struct {
	PlanType  string `json:"plan_type"`
	RateLimit *struct {
		PrimaryWindow   *usageWindow `json:"primary_window"`
		SecondaryWindow *usageWindow `json:"secondary_window"`
	} `json:"rate_limit"`
	Credits *struct {
		HasCredits bool            `json:"has_credits"`
		Unlimited  bool            `json:"unlimited"`
		Balance    json.RawMessage `json:"balance"`
	} `json:"credits"`
}

type usageWindow struct {
	UsedPercent        *float64 `json:"used_percent"`
	LimitWindowSeconds int      `json:"limit_window_seconds"`
	ResetAt            int64    `json:"reset_at"`
}

func (p *usagePoller) Poll(ctx context.Context, now time.Time) subscriptionusage.Reading {
	reading := subscriptionusage.Reading{
		Family: subscriptionusage.FamilyOpenAI,
		Source: subscriptionusage.SourceCodexUsageAPI,
		At:     now,
	}
	token, accountID, err := p.auth(ctx)
	if errors.Is(err, ErrNotSignedIn) {
		reading.Status, reading.Message = subscriptionusage.StatusNotSignedIn, "Sign in to ChatGPT in the Yishan agent"
		return reading
	}
	if err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, fmt.Sprintf("ChatGPT sign-in: %v", err)
		return reading
	}
	body, err := p.fetch(ctx, token, accountID)
	if err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, err.Error()
		return reading
	}
	return readUsage(body, reading)
}

func (p *usagePoller) fetch(ctx context.Context, token, accountID string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, p.url, nil)
	if err != nil {
		return nil, fmt.Errorf("build Codex usage request: %w", err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Accept", "application/json")
	if accountID != "" {
		request.Header.Set("chatgpt-account-id", accountID)
	}
	response, err := p.client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("request Codex usage: %w", err)
	}
	defer func() { _ = response.Body.Close() }() // read-only body; nothing to recover
	body, err := io.ReadAll(io.LimitReader(response.Body, usageMaxBody))
	if err != nil {
		return nil, fmt.Errorf("read Codex usage: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		return nil, &usageHTTPError{StatusCode: response.StatusCode}
	}
	return body, nil
}

// usageHTTPError is a usage endpoint's refusal.
type usageHTTPError struct{ StatusCode int }

func (e *usageHTTPError) Error() string {
	return fmt.Sprintf("Codex usage answered HTTP %d %s", e.StatusCode, http.StatusText(e.StatusCode))
}

// readUsage fills reading from the usage endpoint's answer.
func readUsage(body []byte, reading subscriptionusage.Reading) subscriptionusage.Reading {
	var response usageResponse
	if err := json.Unmarshal(body, &response); err != nil || response.RateLimit == nil {
		reading.Status = subscriptionusage.StatusFailed
		reading.Message = "Codex usage answered in a form this version cannot read"
		return reading
	}
	for _, raw := range []*usageWindow{response.RateLimit.PrimaryWindow, response.RateLimit.SecondaryWindow} {
		if raw == nil || raw.UsedPercent == nil {
			continue
		}
		minutes := raw.LimitWindowSeconds / 60
		window := subscriptionusage.Window{
			Kind:            subscriptionusage.WindowKindOf(minutes),
			UsedPercent:     *raw.UsedPercent,
			DurationMinutes: minutes,
		}
		if raw.ResetAt > 0 {
			window.ResetsAt = subscriptionusage.FormatTime(time.Unix(raw.ResetAt, 0))
		}
		reading.Windows = append(reading.Windows, window)
	}
	if len(reading.Windows) == 0 {
		reading.Status = subscriptionusage.StatusUnavailable
		reading.Message = "This ChatGPT plan reports no Codex limits"
		return reading
	}
	reading.Status, reading.Plan = subscriptionusage.StatusOK, response.PlanType
	if credits := response.Credits; credits != nil {
		reading.Credits = &subscriptionusage.Credits{
			HasCredits: credits.HasCredits, Unlimited: credits.Unlimited,
			Balance: string(trimQuotes(credits.Balance)),
		}
	}
	return reading
}

// trimQuotes reads a JSON string or number as its text.
func trimQuotes(raw json.RawMessage) []byte {
	if len(raw) >= 2 && raw[0] == '"' && raw[len(raw)-1] == '"' {
		return raw[1 : len(raw)-1]
	}
	if string(raw) == "null" {
		return nil
	}
	return raw
}
