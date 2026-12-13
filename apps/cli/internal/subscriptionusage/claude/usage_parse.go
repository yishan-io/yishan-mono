package claude

import (
	"regexp"
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// allModels is how /usage names the weekly window over every model.
const allModels = "all models"

const (
	// windowLinePrefix starts every line of /usage's text that reports a window.
	windowLinePrefix = "Current "
	// usagePartSeparator separates the parts of such a line.
	usagePartSeparator = " · "
	// resetPartPrefix starts the part that gives the reset time.
	resetPartPrefix = "resets "
)

// usedPart matches the first part of a window's line, such as
// "Current week (Fable): 12% used".
var usedPart = regexp.MustCompile(`^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used$`)

// resetZone splits a reset time from its IANA zone: "Dec 8 at 5:40pm (Pacific/Auckland)".
var resetZone = regexp.MustCompile(`^(.+?)(?: \(([^)]+)\))?$`)

// resetLayouts are the reset time forms /usage prints, with and without a
// date and minutes.
var resetLayouts = []struct {
	layout  string
	hasDate bool
}{
	{"Jan 2 at 3:04pm", true},
	{"Jan 2 at 3pm", true},
	{"Jan 2", true},
	{"3:04pm", false},
	{"3pm", false},
}

// parseUsageText reads the windows from /usage's text. It is text written for
// people, so its form can change: unread holds the lines that should report a
// window but could not be read. Other lines are skipped.
func parseUsageText(text string, now time.Time) (windows []subscriptionusage.Window, unread []string) {
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, windowLinePrefix) {
			continue
		}
		if window, ok := parseUsageLine(line, now); ok {
			windows = append(windows, window)
		} else {
			unread = append(unread, line)
		}
	}
	return windows, unread
}

// parseUsageLine reads one window's line, such as
// "Current session: 35% used · 4h 42m of 5h · resets Dec 13 at 1:20pm (Pacific/Auckland)".
// The first part gives the window and its percentage. Of the others only the
// reset time is read, so Claude Code can add parts.
func parseUsageLine(line string, now time.Time) (subscriptionusage.Window, bool) {
	parts := strings.Split(line, usagePartSeparator)
	match := usedPart.FindStringSubmatch(parts[0])
	if match == nil {
		return subscriptionusage.Window{}, false
	}
	used, err := strconv.ParseFloat(match[3], 64)
	if err != nil {
		return subscriptionusage.Window{}, false
	}
	window := subscriptionusage.Window{
		Kind:            subscriptionusage.WindowSession,
		UsedPercent:     used,
		DurationMinutes: subscriptionusage.SessionWindowMinutes,
	}
	if match[1] == "week" {
		window.Kind, window.DurationMinutes = subscriptionusage.WindowWeekly, subscriptionusage.WeeklyWindowMinutes
		if match[2] != allModels {
			window.Model = match[2]
		}
	}
	for _, part := range parts[1:] {
		if reset, ok := strings.CutPrefix(part, resetPartPrefix); ok {
			window.ResetsAt = subscriptionusage.FormatTime(parseResetTime(reset, now))
		}
	}
	return window, true
}

// parseResetTime reads a reset time such as "Dec 8 at 5:40pm (Pacific/Auckland)".
// It has no year: the reset is the next such moment, never more than a day
// in the past. An unknown form is the zero time.
func parseResetTime(text string, now time.Time) time.Time {
	match := resetZone.FindStringSubmatch(text)
	location := time.Local
	if match[2] != "" {
		if loaded, err := time.LoadLocation(match[2]); err == nil {
			location = loaded
		}
	}
	local := now.In(location)
	for _, form := range resetLayouts {
		parsed, err := time.ParseInLocation(form.layout, strings.ToLower(match[1]), location)
		if err != nil {
			continue
		}
		if !form.hasDate {
			reset := time.Date(local.Year(), local.Month(), local.Day(),
				parsed.Hour(), parsed.Minute(), 0, 0, location)
			if reset.Before(now) {
				reset = reset.AddDate(0, 0, 1)
			}
			return reset
		}
		reset := time.Date(local.Year(), parsed.Month(), parsed.Day(),
			parsed.Hour(), parsed.Minute(), 0, 0, location)
		if reset.Before(now.Add(-24 * time.Hour)) { // December's reading of a January reset
			reset = reset.AddDate(1, 0, 0)
		}
		return reset
	}
	return time.Time{}
}

// firstLine is a text's first non-empty line.
func firstLine(text string) string {
	for line := range strings.Lines(text) {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
