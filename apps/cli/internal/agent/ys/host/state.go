package host

import (
	"errors"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
)

// ErrEmptyName is returned by Rename for a blank name.
var ErrEmptyName = errors.New("ys session: name must not be empty")

// ModelInfo describes a model the host can run.
type ModelInfo struct {
	Provider        string
	ID              string
	Name            string
	ContextWindow   int
	MaxOutputTokens int
	Reasoning       bool
	SupportsImages  bool
}

func modelInfoOf(model *ai.Model) *ModelInfo {
	if model == nil {
		return nil
	}
	return &ModelInfo{
		Provider: model.ProviderMeta.ProviderID, ID: model.ID, Name: model.DisplayName,
		ContextWindow: model.Capabilities.ContextWindow, MaxOutputTokens: model.Capabilities.MaxOutputTokens,
		Reasoning: model.ProviderMeta.Reasoning, SupportsImages: model.Capabilities.SupportsImages,
	}
}

// State is a session's current state.
type State struct {
	CWD           string
	Name          string
	SessionFile   string
	Model         *ModelInfo
	ThinkingLevel string
	IsStreaming   bool
	Steering      []string
	FollowUp      []string
}

// State returns the session's current state.
func (s *Session) State() State {
	return State{
		CWD: s.services.CWD(), Name: s.inner.SessionName(), SessionFile: s.inner.Path(),
		Model: modelInfoOf(s.inner.Model()), ThinkingLevel: string(s.inner.ThinkingLevel()),
		IsStreaming: s.inner.IsStreaming(),
		Steering:    nonNilStrings(s.inner.GetSteeringMessages()),
		FollowUp:    nonNilStrings(s.inner.GetFollowUpMessages()),
	}
}

// SetModel switches the session's model and returns it.
func (s *Session) SetModel(ref ModelRef) (ModelInfo, error) {
	if err := s.checkOpen(); err != nil {
		return ModelInfo{}, err
	}
	if ref.Provider == "" || ref.ID == "" {
		return ModelInfo{}, &InvalidOptionsError{Field: "Model", Reason: "needs both provider and id"}
	}
	model, err := buildModel(ref, s.services)
	if err != nil {
		return ModelInfo{}, &ModelNotFoundError{Ref: ref, Err: err}
	}
	if err := guard("set model", func() error { return s.inner.SetModel(model) }); err != nil {
		return ModelInfo{}, fmt.Errorf("set model: %w", err)
	}
	return *modelInfoOf(s.inner.Model()), nil
}

// SetThinkingLevel sets the reasoning effort and returns the level in effect,
// which the model's capabilities may have clamped.
func (s *Session) SetThinkingLevel(level string) (string, error) {
	if err := s.checkOpen(); err != nil {
		return "", err
	}
	if err := guard("set thinking level", func() error { return s.inner.SetThinkingLevel(ai.ModelThinkingLevel(level)) }); err != nil {
		return "", fmt.Errorf("set thinking level: %w", err)
	}
	return string(s.inner.ThinkingLevel()), nil
}

// Stats is a session's message and token counts.
type Stats struct {
	Messages          int
	UserMessages      int
	AssistantMessages int
	ToolCalls         int
	Input             int
	Output            int
	CacheRead         int
	CacheWrite        int
	TotalTokens       int
	CostUSD           float64
	ContextTokens     *int
}

// Stats returns the session's counts.
func (s *Session) Stats() Stats {
	stats := s.inner.GetSessionStats()
	out := Stats{
		Messages: stats.TotalMessages, UserMessages: stats.UserMessages, AssistantMessages: stats.AssistantMessages,
		ToolCalls: stats.ToolCalls, Input: stats.Tokens.Input, Output: stats.Tokens.Output,
		CacheRead: stats.Tokens.CacheRead, CacheWrite: stats.Tokens.CacheWrite, TotalTokens: stats.Tokens.Total,
		CostUSD: stats.Cost,
	}
	if stats.ContextUsage != nil {
		out.ContextTokens = stats.ContextUsage.Tokens
	}
	return out
}

// Rename sets the session's display name, persisted in its transcript.
func (s *Session) Rename(name string) error {
	if err := s.checkOpen(); err != nil {
		return err
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return ErrEmptyName
	}
	if err := guard("rename", func() error { return s.inner.SetName(name) }); err != nil {
		return fmt.Errorf("rename session: %w", err)
	}
	return nil
}

// ModelNotFoundError reports a model reference the host cannot resolve.
type ModelNotFoundError struct {
	Ref ModelRef
	Err error
}

func (e *ModelNotFoundError) Error() string {
	return fmt.Sprintf("ys session: model %s/%s not found: %v", e.Ref.Provider, e.Ref.ID, e.Err)
}

func (e *ModelNotFoundError) Unwrap() error { return e.Err }

func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}
