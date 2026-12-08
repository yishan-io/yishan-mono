package codex

import (
	"encoding/json"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// RateLimitsEventType is the event ChatGPT sends ahead of each Codex reply on
// the WebSocket, where a reply has no response headers.
const RateLimitsEventType = "codex.rate_limits"

// rateLimitsEvent reads both window spellings: the Codex protocol's
// (window_minutes, reset_after_seconds) and the usage endpoint's
// (limit_window_seconds).
type rateLimitsEvent struct {
	Type       string `json:"type"`
	PlanType   string `json:"plan_type"`
	RateLimits *struct {
		Primary         *eventWindow `json:"primary"`
		Secondary       *eventWindow `json:"secondary"`
		PrimaryWindow   *eventWindow `json:"primary_window"`
		SecondaryWindow *eventWindow `json:"secondary_window"`
	} `json:"rate_limits"`
	Credits *struct {
		HasCredits bool            `json:"has_credits"`
		Unlimited  bool            `json:"unlimited"`
		Balance    json.RawMessage `json:"balance"`
	} `json:"credits"`
}

type eventWindow struct {
	UsedPercent        *float64 `json:"used_percent"`
	WindowMinutes      int      `json:"window_minutes"`
	LimitWindowSeconds int      `json:"limit_window_seconds"`
	ResetAt            int64    `json:"reset_at"`
	ResetAfterSeconds  int64    `json:"reset_after_seconds"`
}

// IsRateLimitsEvent reports whether a parsed provider stream event is
// RateLimitsEventType, without decoding the rest; most events are deltas.
func IsRateLimitsEvent(data any) bool {
	event, ok := data.(map[string]any)
	return ok && event["type"] == RateLimitsEventType
}

// ParseStreamEvent reads the Codex windows of a RateLimitsEventType event,
// parsed from JSON as a provider stream event's data; ok is false for any
// other event or one without windows.
func ParseStreamEvent(data any, at time.Time) (reading subscriptionusage.Reading, ok bool) {
	if !IsRateLimitsEvent(data) {
		return subscriptionusage.Reading{}, false
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return subscriptionusage.Reading{}, false
	}
	var event rateLimitsEvent
	if json.Unmarshal(raw, &event) != nil || event.RateLimits == nil {
		return subscriptionusage.Reading{}, false
	}
	limits := event.RateLimits
	for _, window := range []*eventWindow{
		firstWindow(limits.Primary, limits.PrimaryWindow), firstWindow(limits.Secondary, limits.SecondaryWindow),
	} {
		if parsed, ok := window.read(at); ok {
			reading.Windows = append(reading.Windows, parsed)
		}
	}
	if len(reading.Windows) == 0 {
		return subscriptionusage.Reading{}, false
	}
	reading.Family, reading.Source = subscriptionusage.FamilyOpenAI, subscriptionusage.SourceAgentResponse
	reading.Status, reading.At, reading.Partial, reading.Plan = subscriptionusage.StatusOK, at, true, event.PlanType
	if credits := event.Credits; credits != nil {
		reading.Credits = &subscriptionusage.Credits{
			HasCredits: credits.HasCredits, Unlimited: credits.Unlimited, Balance: string(trimQuotes(credits.Balance)),
		}
	}
	return reading, true
}

func firstWindow(windows ...*eventWindow) *eventWindow {
	for _, window := range windows {
		if window != nil {
			return window
		}
	}
	return nil
}

func (w *eventWindow) read(at time.Time) (subscriptionusage.Window, bool) {
	if w == nil || w.UsedPercent == nil {
		return subscriptionusage.Window{}, false
	}
	minutes := w.WindowMinutes
	if minutes == 0 {
		minutes = w.LimitWindowSeconds / 60
	}
	window := subscriptionusage.Window{
		Kind: subscriptionusage.WindowKindOf(minutes), UsedPercent: *w.UsedPercent, DurationMinutes: minutes,
	}
	switch {
	case w.ResetAt > 0:
		window.ResetsAt = subscriptionusage.FormatTime(time.Unix(w.ResetAt, 0))
	case w.ResetAfterSeconds > 0:
		window.ResetsAt = subscriptionusage.FormatTime(at.Add(time.Duration(w.ResetAfterSeconds) * time.Second))
	}
	return window, true
}
