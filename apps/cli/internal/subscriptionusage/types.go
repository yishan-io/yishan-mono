// Package subscriptionusage keeps how much of each subscription's rate-limit
// windows is used: Claude (through Claude Code only) and Codex (through the
// Yishan agent's ChatGPT sign-in), and the balance of a pay-as-you-go account
// the Yishan agent holds a key for (DeepSeek). Readings arrive passively, from Claude
// Code's status line and the Yishan agent's response headers, and actively,
// from a poll when the newest reading is stale. Usage is per account, so a
// reading also covers what the user did outside Yishan.
//
// This package keeps the snapshots and decides when to poll; each provider's
// sources live in a subpackage (claude, codex, deepseek) and reach it as a Poller or a
// Feed, or as readings passed to Service.Record.
package subscriptionusage

import "time"

// The subscriptionUsage methods. A changed snapshot is sent as
// eventbus.TopicSubscriptionUsageChanged.
const (
	MethodList    = "subscriptionUsage.list"
	MethodRefresh = "subscriptionUsage.refresh"
)

// Family is whose subscription a snapshot reads. Every source of one family
// reports the same account's limits.
type Family string

const (
	FamilyAnthropic Family = "anthropic"
	FamilyOpenAI    Family = "openai"
	// FamilyDeepSeek is a pay-as-you-go account: a balance, no windows.
	FamilyDeepSeek Family = "deepseek"
)

// families lists every family in the order List returns them.
var families = []Family{FamilyAnthropic, FamilyOpenAI, FamilyDeepSeek}

// Source is where a reading came from.
type Source string

const (
	// SourceClaudeStatusLine is Claude Code's status line input, written by
	// the Yishan claude wrapper's status line command.
	SourceClaudeStatusLine Source = "claude-statusline"
	// SourceClaudeUsageCommand is `claude -p /usage`.
	SourceClaudeUsageCommand Source = "claude-usage-command"
	// SourceClaudeChat is the get_usage answer of a Claude Code chat's
	// process, asked after a turn.
	SourceClaudeChat Source = "claude-chat"
	// SourceAgentResponse is the headers of a Yishan agent model response.
	SourceAgentResponse Source = "agent-response"
	// SourceCodexUsageAPI is ChatGPT's usage endpoint, read with the Yishan
	// agent's sign-in.
	SourceCodexUsageAPI Source = "codex-usage-api"
	// SourceDeepSeekBalanceAPI is DeepSeek's balance endpoint, read with the
	// Yishan agent's DeepSeek API key.
	SourceDeepSeekBalanceAPI Source = "deepseek-balance-api"
)

// Status is whether the last check of a family succeeded.
type Status string

const (
	StatusOK Status = "ok"
	// StatusNotSignedIn: there is no sign-in to read the usage with.
	StatusNotSignedIn Status = "not-signed-in"
	// StatusUnavailable: the source cannot report subscription usage, such
	// as a missing claude binary or Claude Code on an API key.
	StatusUnavailable Status = "unavailable"
	// StatusFailed: the check ran and failed; the windows read before stay.
	StatusFailed Status = "failed"
	// StatusNotConfigured: the Yishan agent holds no key for the family. A
	// reading with it removes the family's snapshot, so the family is hidden.
	StatusNotConfigured Status = "not-configured"
)

// WindowKind is the length class of a rate-limit window.
type WindowKind string

const (
	// WindowSession is the short window, five hours on current plans.
	WindowSession WindowKind = "session"
	// WindowWeekly is the weekly window, for all models or for Model.
	WindowWeekly WindowKind = "weekly"
)

// The window lengths current plans use, for sources that do not report them.
const (
	SessionWindowMinutes = 5 * 60
	WeeklyWindowMinutes  = 7 * 24 * 60
)

// Window is one rate-limit window of a subscription.
type Window struct {
	Kind WindowKind `json:"kind"`
	// Model names the model a weekly window is limited to; empty for a
	// window over all models.
	Model string `json:"model,omitempty"`
	// UsedPercent is how much of the window is used, 0 to 100.
	UsedPercent float64 `json:"usedPercent"`
	// ResetsAt is when the window resets (RFC 3339); empty when unknown.
	ResetsAt string `json:"resetsAt,omitempty"`
	// DurationMinutes is the window's length when the source reports it.
	DurationMinutes int `json:"durationMinutes,omitempty"`
}

// Credits is a purchased credit balance, used once a window is exhausted.
type Credits struct {
	HasCredits bool   `json:"hasCredits"`
	Unlimited  bool   `json:"unlimited"`
	Balance    string `json:"balance,omitempty"`
}

// Balance is a pay-as-you-go account's balance.
type Balance struct {
	// Available says the account has enough balance to make requests.
	Available  bool              `json:"available"`
	Currencies []CurrencyBalance `json:"currencies"`
}

// CurrencyBalance is the balance in one currency, as decimal strings the
// way the provider reports them.
type CurrencyBalance struct {
	Currency string `json:"currency"`
	Total    string `json:"total"`
	// Granted is the part given free; ToppedUp is the part paid for.
	Granted  string `json:"granted"`
	ToppedUp string `json:"toppedUp"`
}

// Snapshot is the newest reading of one family.
type Snapshot struct {
	Family Family `json:"family"`
	// Source is where Windows or Balance came from.
	Source Source `json:"source,omitempty"`
	// Plan is the subscription plan, such as "pro", when the source names it.
	Plan    string   `json:"plan,omitempty"`
	Windows []Window `json:"windows"`
	Credits *Credits `json:"credits,omitempty"`
	// Balance is a pay-as-you-go account's balance; such a family has no
	// windows.
	Balance *Balance `json:"balance,omitempty"`
	// Status and Message are the outcome of the last check. A failed check
	// keeps the windows and balance read before.
	Status  Status `json:"status"`
	Message string `json:"message,omitempty"`
	// ObservedAt is when Windows or Balance were read (RFC 3339); empty
	// before any.
	ObservedAt string `json:"observedAt,omitempty"`
	// CheckedAt is when the last check ended (RFC 3339), whatever its outcome.
	CheckedAt string `json:"checkedAt,omitempty"`
}

// ListResult is every family's snapshot.
type ListResult struct {
	Snapshots []Snapshot `json:"snapshots"`
}

// Reading is one source's report. A reading without windows or a balance is
// a failed or impossible check: Status and Message say why.
type Reading struct {
	Family  Family
	Source  Source
	Plan    string
	Windows []Window
	Credits *Credits
	Balance *Balance
	Status  Status
	Message string
	At      time.Time
	// Partial marks a source that reports only some of the windows, such as
	// the status line without the per-model ones: the windows it leaves out
	// keep their last reading.
	Partial bool
}

// hasUsage reports whether the reading carries usage, not only an outcome.
func (r Reading) hasUsage() bool {
	return len(r.Windows) > 0 || r.Balance != nil
}

// FormatTime renders t for the wire; the zero time is empty.
func FormatTime(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format(time.RFC3339)
}

// ParseTime reads a time FormatTime wrote; empty or invalid is the zero time.
func ParseTime(value string) time.Time {
	t, err := time.Parse(time.RFC3339, value)
	if err != nil {
		return time.Time{}
	}
	return t
}

// WindowKindOf classifies a window by its length: up to a day is the session
// window, anything longer is weekly.
func WindowKindOf(minutes int) WindowKind {
	if minutes > 0 && minutes <= 24*60 {
		return WindowSession
	}
	return WindowWeekly
}
