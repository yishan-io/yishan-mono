// Package transcript reads conversation text from local agent sessions.
package transcript

import (
	"fmt"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
)

// Session is one session transcript: its id and the message list.
type Session struct {
	SessionID string
	Messages  []Message
}

// Message is one message in a session transcript.
type Message struct {
	Role      string
	Content   string
	Timestamp time.Time
}

// Reader loads local sessions from supported agent formats.
type Reader struct{}

func NewReader() *Reader {
	return &Reader{}
}

// ReadRecentSession reads the most recent session for the given agent that
// matches workspacePath. Returns an error for agents whose session format is
// not supported.
func (r *Reader) ReadRecentSession(agent string, workspacePath string) (*Session, error) {
	switch strings.ToLower(agent) {
	case agentkind.OpenCode:
		return r.readOpenCodeSession(workspacePath)
	case agentkind.Claude:
		return r.readClaudeSession(workspacePath)
	case agentkind.Pi:
		return r.readPiSession(workspacePath)
	case agentkind.Codex, agentkind.Gemini, agentkind.Copilot, agentkind.Cursor:
		// These agents either store no local conversation text (gemini, copilot,
		// cursor) or store only token usage data without message content
		// (codex .jsonl format). Summarization is not supported for them.
		return nil, fmt.Errorf("agent %q does not store readable conversation text locally", agent)
	default:
		return nil, fmt.Errorf("unknown agent kind: %q", agent)
	}
}
