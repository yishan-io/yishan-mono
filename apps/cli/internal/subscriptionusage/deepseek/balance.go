// Package deepseek reads a DeepSeek account's balance with the DeepSeek API
// key the Yishan agent holds; it never reads another tool's key.
package deepseek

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

// balanceURL is DeepSeek's documented balance endpoint.
const balanceURL = "https://api.deepseek.com/user/balance"

const (
	balanceTimeout = 15 * time.Second
	// balanceMaxBody bounds the response read; the real one is a few hundred bytes.
	balanceMaxBody = 1 << 20
)

// ErrNoKey is returned by Key when the Yishan agent holds no DeepSeek key.
var ErrNoKey = errors.New("deepseek balance: no api key")

// Key returns the Yishan agent's DeepSeek API key.
type Key func(ctx context.Context) (string, error)

// balancePoller reads the account's balance. Without a key it reports the
// family as not configured, which hides it; the key is checked on every
// poll, so one added later shows within a poll check.
type balancePoller struct {
	key    Key
	client *http.Client
	url    string
}

func NewBalancePoller(key Key) subscriptionusage.Poller {
	return &balancePoller{key: key, client: &http.Client{Timeout: balanceTimeout}, url: balanceURL}
}

// balanceResponse is DeepSeek's balance answer; the amounts are strings.
type balanceResponse struct {
	IsAvailable  *bool `json:"is_available"`
	BalanceInfos []struct {
		Currency        string `json:"currency"`
		TotalBalance    string `json:"total_balance"`
		GrantedBalance  string `json:"granted_balance"`
		ToppedUpBalance string `json:"topped_up_balance"`
	} `json:"balance_infos"`
}

func (p *balancePoller) Poll(ctx context.Context, now time.Time) subscriptionusage.Reading {
	reading := subscriptionusage.Reading{
		Family: subscriptionusage.FamilyDeepSeek,
		Source: subscriptionusage.SourceDeepSeekBalanceAPI,
		At:     now,
	}
	key, err := p.key(ctx)
	if errors.Is(err, ErrNoKey) {
		reading.Status = subscriptionusage.StatusNotConfigured
		return reading
	}
	if err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, fmt.Sprintf("DeepSeek API key: %v", err)
		return reading
	}
	body, err := p.fetch(ctx, key)
	if err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, err.Error()
		return reading
	}
	return readBalance(body, reading)
}

func (p *balancePoller) fetch(ctx context.Context, key string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, p.url, nil)
	if err != nil {
		return nil, fmt.Errorf("build DeepSeek balance request: %w", err)
	}
	request.Header.Set("Authorization", "Bearer "+key)
	request.Header.Set("Accept", "application/json")
	response, err := p.client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("request DeepSeek balance: %w", err)
	}
	defer func() { _ = response.Body.Close() }() // read-only body; nothing to recover
	body, err := io.ReadAll(io.LimitReader(response.Body, balanceMaxBody))
	if err != nil {
		return nil, fmt.Errorf("read DeepSeek balance: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		return nil, &balanceHTTPError{StatusCode: response.StatusCode}
	}
	return body, nil
}

// balanceHTTPError is the balance endpoint's refusal.
type balanceHTTPError struct{ StatusCode int }

func (e *balanceHTTPError) Error() string {
	switch e.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return "DeepSeek rejected the API key"
	case http.StatusTooManyRequests:
		return "DeepSeek is rate limiting balance checks"
	}
	return fmt.Sprintf("DeepSeek balance answered HTTP %d %s", e.StatusCode, http.StatusText(e.StatusCode))
}

// readBalance fills reading from the balance endpoint's answer.
func readBalance(body []byte, reading subscriptionusage.Reading) subscriptionusage.Reading {
	var response balanceResponse
	if err := json.Unmarshal(body, &response); err != nil || response.IsAvailable == nil {
		reading.Status = subscriptionusage.StatusFailed
		reading.Message = "DeepSeek balance answered in a form this version cannot read"
		return reading
	}
	balance := &subscriptionusage.Balance{
		Available:  *response.IsAvailable,
		Currencies: make([]subscriptionusage.CurrencyBalance, 0, len(response.BalanceInfos)),
	}
	for _, info := range response.BalanceInfos {
		balance.Currencies = append(balance.Currencies, subscriptionusage.CurrencyBalance{
			Currency: info.Currency, Total: info.TotalBalance,
			Granted: info.GrantedBalance, ToppedUp: info.ToppedUpBalance,
		})
	}
	reading.Status, reading.Balance = subscriptionusage.StatusOK, balance
	return reading
}
