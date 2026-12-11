// Package claude reads the usage of the Claude subscription through Claude
// Code only, so its sign-in never leaves Claude Code: the status line input
// of Yishan-launched sessions (Feed, fed by StatusLine), the Claude Code chats
// (ChatUsage) and Claude Code's own /usage and auth status for the plan
// (NewUsagePoller).
package claude

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// StatusLineFileName is the file in the Yishan run directory where the claude
// wrapper's status line command leaves Claude Code's latest status line input
// that has rate limits. Every Claude Code session writes the same file: usage
// is per account, so the last write is the newest reading.
const StatusLineFileName = "claude-statusline.json"

// statusLineInput is the part of Claude Code's status line input this package
// reads.
type statusLineInput struct {
	RateLimits *struct {
		FiveHour *statusLineWindow `json:"five_hour"`
		SevenDay *statusLineWindow `json:"seven_day"`
	} `json:"rate_limits"`
}

type statusLineWindow struct {
	UsedPercentage *float64 `json:"used_percentage"`
	// Utilization is the usage endpoint's name for the same value, accepted
	// so a rename degrades instead of going dark.
	Utilization *float64 `json:"utilization"`
	// ResetsAt is Unix seconds; an RFC 3339 string is accepted too.
	ResetsAt json.RawMessage `json:"resets_at"`
}

// parseStatusLine reads the rate-limit windows from a status line input.
// ok is false when it has none, as for a session on an API key.
func parseStatusLine(data []byte) (windows []subscriptionusage.Window, ok bool) {
	var input statusLineInput
	if err := json.Unmarshal(data, &input); err != nil || input.RateLimits == nil {
		return nil, false
	}
	if window, ok := input.RateLimits.FiveHour.window(
		subscriptionusage.WindowSession,
		subscriptionusage.SessionWindowMinutes,
	); ok {
		windows = append(windows, window)
	}
	if window, ok := input.RateLimits.SevenDay.window(
		subscriptionusage.WindowWeekly,
		subscriptionusage.WeeklyWindowMinutes,
	); ok {
		windows = append(windows, window)
	}
	return windows, len(windows) > 0
}

func (w *statusLineWindow) window(kind subscriptionusage.WindowKind, minutes int) (subscriptionusage.Window, bool) {
	if w == nil {
		return subscriptionusage.Window{}, false
	}
	used := w.UsedPercentage
	if used == nil {
		used = w.Utilization
	}
	if used == nil {
		return subscriptionusage.Window{}, false
	}
	return subscriptionusage.Window{
		Kind:            kind,
		UsedPercent:     *used,
		ResetsAt:        resetTime(w.ResetsAt),
		DurationMinutes: minutes,
	}, true
}

// resetTime reads a reset time given as Unix seconds or an RFC 3339 string.
func resetTime(raw json.RawMessage) string {
	text := strings.Trim(string(raw), `"`)
	if seconds, err := strconv.ParseFloat(text, 64); err == nil && seconds > 0 {
		return subscriptionusage.FormatTime(time.Unix(int64(seconds), 0))
	}
	return subscriptionusage.FormatTime(subscriptionusage.ParseTime(text))
}

// Feed reads the status line file whenever it changed since the
// last read. subscriptionusage.Reading on a fixed cadence also coalesces the bursts of writes
// several busy Claude Code sessions make.
type Feed struct {
	path     string
	readMod  time.Time
	readSize int64
}

// NewFeed reads the status line file at path (StatusLineFileName in the run
// directory).
func NewFeed(path string) *Feed { return &Feed{path: path} }

// Next returns a reading when the file changed and holds rate limits. A
// missing file is no reading: no Claude Code session wrote one yet.
func (f *Feed) Next() (subscriptionusage.Reading, bool, error) {
	info, err := os.Stat(f.path)
	if errors.Is(err, fs.ErrNotExist) {
		return subscriptionusage.Reading{}, false, nil
	}
	if err != nil {
		return subscriptionusage.Reading{}, false, fmt.Errorf("stat %s: %w", f.path, err)
	}
	if info.ModTime().Equal(f.readMod) && info.Size() == f.readSize {
		return subscriptionusage.Reading{}, false, nil
	}
	data, err := os.ReadFile(f.path)
	if err != nil {
		return subscriptionusage.Reading{}, false, fmt.Errorf("read %s: %w", f.path, err)
	}
	f.readMod, f.readSize = info.ModTime(), info.Size()
	windows, ok := parseStatusLine(data)
	if !ok {
		return subscriptionusage.Reading{}, false, nil
	}
	return subscriptionusage.Reading{
		Family: subscriptionusage.FamilyAnthropic, Source: subscriptionusage.SourceClaudeStatusLine, Windows: windows,
		Status: subscriptionusage.StatusOK, At: info.ModTime(), Partial: true,
	}, true, nil
}
