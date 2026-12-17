package claudestream

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
)

// defaultModel is the model value of the CLI's own default.
const defaultModel = "default"

// settingsTimeout bounds get_settings, which only fills in the state.
const settingsTimeout = 5 * time.Second

var (
	// ErrUnknownModel reports an empty model.
	ErrUnknownModel = errors.New("no claude model given")
	// ErrUnsupportedEffort reports an effort level the current model does not take.
	ErrUnsupportedEffort = errors.New("the model does not support this effort level")
)

// Model is a model the CLI offers, from the initialize reply.
type Model struct {
	// Value is what set_model and --model take: an alias such as "opus", or "default".
	Value string
	// Resolved is the model id the value runs today.
	Resolved    string
	Name        string
	Description string
	// EffortLevels are the effort levels the model takes; empty when it takes none.
	EffortLevels []string
	// ContextWindow is the model's context size, once a turn reported it.
	ContextWindow int
}

// initReply is the part of the initialize reply the session reads. The reply
// also holds the account; it is never decoded or logged.
type initReply struct {
	PermissionMode string        `json:"current_permission_mode"`
	Commands       []initCommand `json:"commands"`
	Agents         []initAgent   `json:"agents"`
	Models         []struct {
		Value                 string   `json:"value"`
		ResolvedModel         string   `json:"resolvedModel"`
		DisplayName           string   `json:"displayName"`
		Description           string   `json:"description"`
		SupportsEffort        bool     `json:"supportsEffort"`
		SupportedEffortLevels []string `json:"supportedEffortLevels"`
	} `json:"models"`
}

func (r initReply) models() []Model {
	out := make([]Model, 0, len(r.Models))
	for _, m := range r.Models {
		name := m.DisplayName
		if m.Value == defaultModel {
			name = defaultModelName(m.DisplayName, m.Description)
		}
		model := Model{Value: m.Value, Resolved: m.ResolvedModel, Name: name, Description: m.Description}
		if m.SupportsEffort {
			model.EffortLevels = m.SupportedEffortLevels
		}
		out = append(out, model)
	}
	return out
}

// defaultModelName names the CLI's default after the model it runs, as the
// description starts with it: "Default (recommended)" with "Opus 5.5 · Best for
// everyday, complex tasks" is "Default · Opus 5.5". Without such a description
// the CLI's own name stays.
func defaultModelName(displayName, description string) string {
	runs, _, found := strings.Cut(description, " · ")
	runs = strings.TrimSpace(runs)
	if !found || runs == "" {
		return displayName
	}
	base, _, _ := strings.Cut(displayName, " (")
	return strings.TrimSpace(base) + " · " + runs
}

// appliedSettings is what get_settings reports in effect: the resolved model
// and effort level. The rest of its reply (every settings source) is skipped.
type appliedSettings struct {
	Applied struct {
		Model  string `json:"model"`
		Effort string `json:"effort"`
	} `json:"applied"`
}

// Models returns the models the CLI offers, with the context windows turns
// reported.
func (s *Session) Models() []Model {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := slices.Clone(s.models)
	for i := range out {
		out[i].ContextWindow = s.translator.ContextWindows[out[i].Resolved]
	}
	return out
}

// SetModel switches the model; the next turn runs it. It returns the model in
// effect, and keeps it for a process started later.
func (s *Session) SetModel(ctx context.Context, value string) (Model, error) {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return Model{}, ErrSessionClosed
	}
	if strings.TrimSpace(value) == "" {
		s.mu.Unlock()
		return Model{}, ErrUnknownModel
	}
	// The CLI also takes aliases and ids it does not list, such as "sonnet".
	model, ok := s.findModelLocked(value)
	if !ok {
		model = Model{Value: value, Resolved: value, Name: value}
	}
	if err := s.ensureProcessLocked(ctx); err != nil {
		s.mu.Unlock()
		return Model{}, err
	}
	proc := s.proc
	s.mu.Unlock()
	reply, err := proc.request(ctx, map[string]any{"subtype": "set_model", "model": value})
	if err != nil {
		return Model{}, fmt.Errorf("set claude model: %w", err)
	}
	var set struct {
		Model string `json:"model"`
	}
	if json.Unmarshal(reply, &set) == nil && set.Model != "" {
		model.Resolved = set.Model
	}
	applied := s.readApplied(ctx, proc)
	used, hasUsage := s.readContextUsage(ctx, proc)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.chosenModel = value
	s.translator.Model = model.Resolved
	if hasUsage {
		s.noteContextLocked(used)
	}
	if applied.Applied.Effort != "" {
		s.state.Effort = applied.Applied.Effort
	}
	model.ContextWindow = s.translator.ContextWindows[model.Resolved]
	return model, nil
}

// SetEffort sets the effort level of the next turns and keeps it for a
// process started later.
func (s *Session) SetEffort(ctx context.Context, level string) (string, error) {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return "", ErrSessionClosed
	}
	if model, ok := s.currentModelLocked(); ok && !slices.Contains(model.EffortLevels, level) {
		s.mu.Unlock()
		return "", fmt.Errorf("%w: %s on %s", ErrUnsupportedEffort, level, model.Name)
	}
	if err := s.ensureProcessLocked(ctx); err != nil {
		s.mu.Unlock()
		return "", err
	}
	proc := s.proc
	s.mu.Unlock()
	_, err := proc.request(ctx, map[string]any{
		"subtype": "apply_flag_settings", "settings": map[string]any{"effortLevel": level},
	})
	if err != nil {
		return "", fmt.Errorf("set claude effort: %w", err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.chosenEffort, s.state.Effort = level, level
	return level, nil
}

// contextUsage is what get_context_usage reports: the context in use and its
// limit. Its per-category breakdown is skipped.
type contextUsage struct {
	TotalTokens int `json:"totalTokens"`
	MaxTokens   int `json:"maxTokens"`
}

// readContextUsage asks the CLI for the running model's context, so the
// chat shows its window before the first turn reports it.
func (s *Session) readContextUsage(ctx context.Context, proc *process) (contextUsage, bool) {
	ctx, cancel := context.WithTimeout(ctx, settingsTimeout)
	defer cancel()
	reply, err := proc.request(ctx, map[string]any{"subtype": "get_context_usage", "detail": "summary"})
	var used contextUsage
	if err != nil || json.Unmarshal(reply, &used) != nil || used.MaxTokens <= 0 {
		return contextUsage{}, false
	}
	return used, true
}

// noteContextLocked keeps a context usage reading for the running model.
func (s *Session) noteContextLocked(used contextUsage) {
	model := s.translator.Model
	if current, ok := s.currentModelLocked(); ok && model == "" {
		model = current.Resolved
	}
	if model != "" {
		s.translator.ContextWindows[model] = used.MaxTokens
	}
	if used.TotalTokens > 0 {
		tokens := used.TotalTokens
		s.translator.Stats.ContextTokens = &tokens
	}
}

// readApplied asks the CLI for the model and effort in effect; a CLI that
// cannot tell reports nothing.
func (s *Session) readApplied(ctx context.Context, proc *process) appliedSettings {
	var applied appliedSettings
	ctx, cancel := context.WithTimeout(ctx, settingsTimeout)
	defer cancel()
	reply, err := proc.request(ctx, map[string]any{"subtype": "get_settings"})
	if err == nil {
		_ = json.Unmarshal(reply, &applied) // an unknown shape reports nothing
	}
	return applied
}

// findModelLocked finds an offered model by its value.
func (s *Session) findModelLocked(value string) (Model, bool) {
	for _, model := range s.models {
		if model.Value == value {
			return model, true
		}
	}
	return Model{}, false
}

// currentModelLocked is the offered model that runs now: the chosen one,
// else the one whose resolved id runs, else the CLI's "default" before
// anything ran.
func (s *Session) currentModelLocked() (Model, bool) {
	if model, ok := s.findModelLocked(s.chosenModel); ok {
		return model, true
	}
	for _, model := range s.models {
		if model.Resolved == s.translator.Model {
			return model, true
		}
	}
	if s.chosenModel == "" && s.translator.Model == "" {
		return s.findModelLocked(defaultModel)
	}
	return Model{}, false
}

// controlArgsLocked re-applies the chosen model and effort to a new process.
func (s *Session) controlArgsLocked() []string {
	var args []string
	if s.chosenModel != "" {
		args = append(args, "--model", s.chosenModel)
	}
	if s.chosenEffort != "" {
		args = append(args, "--effort", s.chosenEffort)
	}
	return args
}

// CurrentModel is the offered model that runs now; false when the running
// model is not one the CLI listed.
func (s *Session) CurrentModel() (Model, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	model, ok := s.currentModelLocked()
	if ok {
		model.ContextWindow = s.translator.ContextWindows[model.Resolved]
	}
	return model, ok
}
