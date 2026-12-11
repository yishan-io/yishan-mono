package claude

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/subscriptionusage"
)

const (
	// chatAskInterval is the least time between two usage asks, over all
	// chats: usage is per account, and Claude Code leaves out the per-model
	// windows for a while when it is asked many times in a row.
	chatAskInterval = time.Minute
	// chatAskTimeout bounds one ask, which takes about a second.
	chatAskTimeout = 10 * time.Second
)

// errNoChatUsage reports an answer without subscription windows, as from a
// session on an API key.
var errNoChatUsage = errors.New("claude reported no subscription usage")

// AskUsage asks a running Claude Code chat for the account's usage and
// returns its get_usage answer.
type AskUsage func(ctx context.Context) (json.RawMessage, error)

// Recorder takes the readings, and says whether usage is tracked.
type Recorder interface {
	Enabled() bool
	Record(reading subscriptionusage.Reading)
}

// ChatUsage reads the usage from Claude Code chats as their turns end. A
// failed ask records nothing: the poll still checks a stale snapshot.
type ChatUsage struct {
	recorder Recorder
	ctx      context.Context // ends with Close
	cancel   context.CancelFunc

	mu sync.Mutex
	// ask is the chat whose turn ended last; nil when no ask is due.
	ask   AskUsage
	asked time.Time
	timer *time.Timer
}

// NewChatUsage records what the chats report in recorder.
func NewChatUsage(recorder Recorder) *ChatUsage {
	ctx, cancel := context.WithCancel(context.Background())
	return &ChatUsage{recorder: recorder, ctx: ctx, cancel: cancel}
}

// TurnEnded asks the chat whose turn ended for the usage, in the background:
// at once, or when chatAskInterval has passed since the last ask. Turns that
// end meanwhile share that ask.
func (c *ChatUsage) TurnEnded(ask AskUsage) {
	if !c.recorder.Enabled() {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.ctx.Err() != nil {
		return
	}
	due := c.ask != nil
	c.ask = ask
	if !due {
		c.timer = time.AfterFunc(max(0, chatAskInterval-time.Since(c.asked)), c.read)
	}
}

// Close drops the ask that is due and cancels the one running.
func (c *ChatUsage) Close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cancel()
	if c.timer != nil {
		c.timer.Stop()
	}
}

func (c *ChatUsage) read() {
	c.mu.Lock()
	ask := c.ask
	c.ask, c.asked = nil, time.Now()
	c.mu.Unlock()
	if !c.recorder.Enabled() { // turned off while the ask waited
		return
	}
	ctx, cancel := context.WithTimeout(c.ctx, chatAskTimeout)
	defer cancel()
	answer, err := ask(ctx)
	if err != nil {
		log.Debug().Err(err).Msg("subscription usage: claude chat did not report it")
		return
	}
	reading, err := parseChatUsage(answer, time.Now())
	if err != nil {
		log.Debug().Err(err).Msg("subscription usage: claude chat answer not used")
		return
	}
	c.recorder.Record(reading)
}

// chatUsageAnswer is the part of the get_usage answer this reads. Every
// percentage in it is 0 to 100.
type chatUsageAnswer struct {
	Available  bool `json:"rate_limits_available"`
	RateLimits *struct {
		FiveHour *statusLineWindow `json:"five_hour"`
		SevenDay *statusLineWindow `json:"seven_day"`
		Limits   []chatUsageLimit  `json:"limits"`
	} `json:"rate_limits"`
}

// chatUsageLimit is one entry of the answer's list of every limit, of which
// only the weekly ones for a single model are read.
type chatUsageLimit struct {
	Kind     string          `json:"kind"`
	Percent  *float64        `json:"percent"`
	ResetsAt json.RawMessage `json:"resets_at"`
	Scope    *struct {
		Model *struct {
			DisplayName string `json:"display_name"`
		} `json:"model"`
	} `json:"scope"`
}

// weeklyScopedLimit is the kind of a weekly limit for one model.
const weeklyScopedLimit = "weekly_scoped"

func (l chatUsageLimit) window() (subscriptionusage.Window, bool) {
	if l.Kind != weeklyScopedLimit || l.Scope == nil || l.Scope.Model == nil || l.Scope.Model.DisplayName == "" {
		return subscriptionusage.Window{}, false
	}
	limit := statusLineWindow{Utilization: l.Percent, ResetsAt: l.ResetsAt}
	window, ok := limit.window(subscriptionusage.WindowWeekly, subscriptionusage.WeeklyWindowMinutes)
	window.Model = l.Scope.Model.DisplayName
	return window, ok
}

// parseChatUsage reads a get_usage answer. An answer without the list of
// limits is partial: Claude Code leaves it out at times.
func parseChatUsage(answer json.RawMessage, now time.Time) (subscriptionusage.Reading, error) {
	var usage chatUsageAnswer
	if err := json.Unmarshal(answer, &usage); err != nil {
		return subscriptionusage.Reading{}, fmt.Errorf("read claude usage answer: %w", err)
	}
	if !usage.Available || usage.RateLimits == nil {
		return subscriptionusage.Reading{}, errNoChatUsage
	}
	limits := usage.RateLimits
	var windows []subscriptionusage.Window
	add := func(window subscriptionusage.Window, ok bool) {
		if ok {
			window.ResetsAt = toMinute(window.ResetsAt)
			windows = append(windows, window)
		}
	}
	add(limits.FiveHour.window(subscriptionusage.WindowSession, subscriptionusage.SessionWindowMinutes))
	add(limits.SevenDay.window(subscriptionusage.WindowWeekly, subscriptionusage.WeeklyWindowMinutes))
	for _, limit := range limits.Limits {
		add(limit.window())
	}
	if len(windows) == 0 {
		return subscriptionusage.Reading{}, errNoChatUsage
	}
	return subscriptionusage.Reading{
		Family: subscriptionusage.FamilyAnthropic, Source: subscriptionusage.SourceClaudeChat, Windows: windows,
		Status: subscriptionusage.StatusOK, At: now, Partial: len(limits.Limits) == 0,
	}, nil
}

// toMinute rounds a reset time, which differs by a second or so from one
// answer to the next and would look like a change each time.
func toMinute(resetsAt string) string {
	return subscriptionusage.FormatTime(subscriptionusage.ParseTime(resetsAt).Round(time.Minute))
}
