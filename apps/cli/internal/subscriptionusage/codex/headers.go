// Package codex reads the usage of the ChatGPT (Codex) subscription with the
// Yishan agent's own sign-in: what its model replies carry (the response
// headers over HTTP, ParseResponseHeaders; the codex.rate_limits event over
// the WebSocket, ParseStreamEvent) and ChatGPT's usage endpoint
// (NewUsagePoller). It never reads the Codex CLI's credentials.
package codex

import (
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// headerPrefix starts every rate-limit header of a ChatGPT (Codex)
// response, such as x-codex-primary-used-percent.
const headerPrefix = "x-codex-"

// headerWindows are the two windows a Codex response reports.
var headerWindows = []string{"primary", "secondary"}

// ParseResponseHeaders reads the subscription windows a model response's
// headers carry. ok is false for a response without them, such as one from a
// provider other than ChatGPT. Header names are matched case-insensitively.
func ParseResponseHeaders(headers map[string]string, at time.Time) (subscriptionusage.Reading, bool) {
	codex := make(map[string]string)
	for name, value := range headers {
		if lower := strings.ToLower(name); strings.HasPrefix(lower, headerPrefix) {
			codex[strings.TrimPrefix(lower, headerPrefix)] = strings.TrimSpace(value)
		}
	}
	var windows []subscriptionusage.Window
	for _, name := range headerWindows {
		if window, ok := headerWindow(codex, name, at); ok {
			windows = append(windows, window)
		}
	}
	if len(windows) == 0 {
		return subscriptionusage.Reading{}, false
	}
	return subscriptionusage.Reading{
		Family: subscriptionusage.FamilyOpenAI, Source: subscriptionusage.SourceAgentResponse, Windows: windows,
		Credits: headerCredits(codex), Status: subscriptionusage.StatusOK, At: at, Partial: true,
	}, true
}

func headerWindow(codex map[string]string, name string, at time.Time) (subscriptionusage.Window, bool) {
	used, err := strconv.ParseFloat(codex[name+"-used-percent"], 64)
	if err != nil {
		return subscriptionusage.Window{}, false
	}
	minutes, _ := strconv.Atoi(codex[name+"-window-minutes"]) // 0 when absent
	window := subscriptionusage.Window{
		Kind:            subscriptionusage.WindowKindOf(minutes),
		UsedPercent:     used,
		DurationMinutes: minutes,
	}
	if resetAt, err := strconv.ParseInt(codex[name+"-reset-at"], 10, 64); err == nil {
		window.ResetsAt = subscriptionusage.FormatTime(time.Unix(resetAt, 0))
	} else if after, err := strconv.ParseInt(codex[name+"-reset-after-seconds"], 10, 64); err == nil {
		window.ResetsAt = subscriptionusage.FormatTime(at.Add(time.Duration(after) * time.Second))
	}
	return window, true
}

func headerCredits(codex map[string]string) *subscriptionusage.Credits {
	hasCredits, hasErr := strconv.ParseBool(codex["credits-has-credits"])
	unlimited, unlimitedErr := strconv.ParseBool(codex["credits-unlimited"])
	if hasErr != nil && unlimitedErr != nil {
		return nil
	}
	return &subscriptionusage.Credits{HasCredits: hasCredits, Unlimited: unlimited, Balance: codex["credits-balance"]}
}
