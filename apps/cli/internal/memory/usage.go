package memory

import (
	"context"
	"time"
	"unicode/utf8"

	"github.com/rs/zerolog/log"
)

// Agents that read memory, as recorded in the usage log.
const (
	AgentYishan     = "ys"
	AgentClaude     = "claude"
	AgentExtraction = "extraction"
)

// Memory tools, as recorded in the usage log.
const (
	ToolSearch = "search"
	ToolRead   = "read"
	ToolSave   = "save"
)

// Caller names the agent session that reads memory. A render or tool call
// without a SessionID (a manual `yishan memory render`, say) is not recorded.
type Caller struct {
	Agent     string
	SessionID string
}

// SectionUse is what one section of a rendered block cost and held.
type SectionUse struct {
	Tokens int
	// Full counts the entries shown with their body, Listed those shown as
	// one line, Omitted those that did not fit at all.
	Full, Listed, Omitted int
}

// RenderUse is what a session start injected.
type RenderUse struct {
	At        time.Time
	Caller    Caller
	ProjectID string
	Budget    int
	// Chars and Tokens measure the whole block, tag excluded.
	Chars, Tokens         int
	Pinned, User, Project SectionUse
}

// ToolUse is one memory tool call. ResultCount is the number of search
// results, 1 for a read or save that found or wrote an entry, and for an
// extraction the entries it saved.
type ToolUse struct {
	At          time.Time
	Caller      Caller
	ProjectID   string
	Tool        string
	ResultCount int
	Failed      bool
}

// UsageRecorder keeps the usage log. Its errors never fail the memory call
// that is recorded.
type UsageRecorder interface {
	RecordRender(ctx context.Context, use RenderUse) error
	RecordToolUse(ctx context.Context, use ToolUse) error
}

// recordRender logs a session start's render when the service has a
// recorder and the render names its session.
func (s *Service) recordRender(ctx context.Context, use RenderUse) {
	if s.usage == nil || use.Caller.SessionID == "" {
		return
	}
	use.At = s.now()
	if err := s.usage.RecordRender(ctx, use); err != nil {
		log.Warn().Err(err).Str("session", use.Caller.SessionID).Msg("record memory render")
	}
}

// RecordToolUse logs one memory tool call; a recording failure is logged and
// otherwise ignored.
func (s *Service) RecordToolUse(ctx context.Context, use ToolUse) error {
	if s.usage == nil || use.Caller.Agent == "" {
		return nil
	}
	use.At = s.now()
	if err := s.usage.RecordToolUse(ctx, use); err != nil {
		log.Warn().Err(err).Str("tool", use.Tool).Msg("record memory tool use")
	}
	return nil
}

// EstimateTokens estimates the tokens of text without a tokenizer: four
// ASCII characters per token, and one token per other character, which is
// close for CJK text and errs high for accented Latin.
func EstimateTokens(text string) int {
	ascii, other := 0, 0
	for _, r := range text {
		if r < utf8.RuneSelf {
			ascii++
		} else {
			other++
		}
	}
	return (ascii+3)/4 + other
}
