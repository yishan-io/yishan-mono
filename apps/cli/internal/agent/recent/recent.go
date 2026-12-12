// Package recent lists a folder's past agent sessions of every agent, merged
// into one list, most recent first.
package recent

import (
	"cmp"
	"errors"
	"fmt"
	"slices"

	"github.com/rs/zerolog/log"
)

const (
	// DefaultLimit is how many sessions a list returns when the caller names no limit.
	DefaultLimit = 10
	// MaxLimit caps a caller's limit.
	MaxLimit = 50
)

// RecentSession is one past session of an agent.
type RecentSession struct {
	// AgentKind names the agent that ran the session: "ys" or "claude".
	AgentKind string `json:"agentKind"`
	SessionID string `json:"sessionId"`
	// Timestamp is the session's last change, in Unix milliseconds.
	Timestamp   int64  `json:"timestamp"`
	Name        string `json:"name,omitempty"`
	PreviewText string `json:"previewText,omitempty"`
	Model       string `json:"model,omitempty"`
	CWD         string `json:"cwd"`
	// Running says a Claude Code process has the session open now, in a chat,
	// a terminal or outside Yishan: a second one must not open it.
	Running bool `json:"running,omitempty"`
	// TerminalID is the Yishan terminal session that process runs in, if any.
	TerminalID string `json:"terminalId,omitempty"`
}

// Source lists one agent's sessions of a folder. Its sessions carry its kind.
type Source struct {
	AgentKind string
	List      func(cwd string) ([]RecentSession, error)
}

// Service merges the sessions of its sources.
type Service struct {
	sources []Source
}

// NewService serves the sessions of sources; a source with no List is skipped.
func NewService(sources ...Source) *Service {
	kept := make([]Source, 0, len(sources))
	for _, source := range sources {
		if source.List != nil {
			kept = append(kept, source)
		}
	}
	return &Service{sources: kept}
}

// List returns cwd's most recent sessions of every source, at most limit of
// them. A source that fails is left out; the list fails only when every
// source fails.
func (s *Service) List(cwd string, limit int) ([]RecentSession, error) {
	var merged []RecentSession
	var failures []error
	for _, source := range s.sources {
		sessions, err := source.List(cwd)
		if err != nil {
			log.Warn().Err(err).Str("agent", source.AgentKind).Msg("failed to list recent sessions")
			failures = append(failures, fmt.Errorf("list %s sessions: %w", source.AgentKind, err))
			continue
		}
		for _, session := range sessions {
			session.AgentKind = source.AgentKind
			merged = append(merged, session)
		}
	}
	if len(s.sources) > 0 && len(failures) == len(s.sources) {
		return nil, errors.Join(failures...)
	}
	slices.SortStableFunc(merged, func(a, b RecentSession) int { return cmp.Compare(b.Timestamp, a.Timestamp) })
	if len(merged) > limit {
		merged = merged[:limit]
	}
	return merged, nil
}
