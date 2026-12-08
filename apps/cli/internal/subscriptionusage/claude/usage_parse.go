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

// usageLine matches one window of Claude Code's /usage text, such as
// "Current week (Fable): 12% used · resets Dec 15 at 3pm (Pacific/Auckland)".
var usageLine = regexp.MustCompile(
	`^Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used(?: · resets (.+?))?$`)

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
// people, so a line it does not recognise is skipped and the caller decides
// what no windows at all means.
func parseUsageText(text string, now time.Time) []subscriptionusage.Window {
	var windows []subscriptionusage.Window
	for line := range strings.Lines(text) {
		match := usageLine.FindStringSubmatch(strings.TrimSpace(line))
		if match == nil {
			continue
		}
		used, err := strconv.ParseFloat(match[3], 64)
		if err != nil {
			continue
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
		if match[4] != "" {
			window.ResetsAt = subscriptionusage.FormatTime(parseResetTime(match[4], now))
		}
		windows = append(windows, window)
	}
	return windows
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
