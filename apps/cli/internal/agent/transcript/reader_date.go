package transcript

import (
	"fmt"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

// isSummarizeJobSession returns true when the session is a yishan background
// summarization job rather than a real user session. These sessions are created
// by the daemon calling the agent CLI non-interactively to summarize MEMORY.md.
// They are identified by their first user message starting with the known
// summarization prompt prefix, which should never appear in real user sessions.
//
// The prefix is also matched with a leading quote character ("Summarize...) because
// the daemon passes the prompt as a JSON-encoded argument, causing opencode to
// store it with an escaped leading quote in the SQLite text field.
func isSummarizeJobSession(session *Session) bool {
	const summarizePrefix = "Summarize the following AI coding conversation for a developer's project memory file."
	for _, msg := range session.Messages {
		if msg.Role == "user" {
			text := strings.TrimSpace(msg.Content)
			// Match both raw and JSON-escaped variants.
			return strings.HasPrefix(text, summarizePrefix) ||
				strings.HasPrefix(text, `"`+summarizePrefix)
		}
	}
	return false
}

// ReadSessionsForDate returns all sessions from the given UTC date for the
// specified agent. Used by the daily persona batch extractor to collect all
// sessions from the previous day across all workspaces.
func (r *Reader) ReadSessionsForDate(agent string, date time.Time) ([]*Session, error) {
	switch strings.ToLower(agent) {
	case agentkind.OpenCode:
		return r.readOpenCodeSessionsForDate(date)
	case agentkind.Claude:
		return r.readClaudeSessionsForDate(date)
	default:
		return nil, fmt.Errorf("agent %q does not support date-range session reading", agent)
	}
}

// dayBoundsMs returns the start (inclusive) and end (inclusive) of the given UTC
// date as millisecond Unix timestamps, matching opencode's time_created column type.
func dayBoundsMs(date time.Time) (int64, int64) {
	y, m, d := date.UTC().Date()
	start := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	end := time.Date(y, m, d, 23, 59, 59, 999999999, time.UTC)
	return start.UnixMilli(), end.UnixMilli()
}
