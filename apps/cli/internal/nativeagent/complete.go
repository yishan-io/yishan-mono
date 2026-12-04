package nativeagent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
)

// ErrNoModel is returned by Complete when no model can answer: none is
// named, none is set as the default and no provider is signed in.
var ErrNoModel = errors.New("ys agent: no model available")

// Complete sends one prompt to a model, outside any session, and returns the
// text of its answer. model is "provider/id"; empty selects the agent's
// default model, else the first available one.
func (a *Agent) Complete(ctx context.Context, model, system, prompt string) (string, error) {
	chosen, err := a.completionModel(ctx, model)
	if err != nil {
		return "", err
	}
	request := ai.Context{SystemPrompt: system, Messages: []ai.Message{ai.UserMessage{Content: ai.UserText(prompt)}}}
	answer := a.providers.Runtime().CompleteSimple(ctx, chosen, request)
	if answer == nil {
		return "", fmt.Errorf("ys agent: %s/%s returned nothing", chosen.Provider, chosen.ID)
	}
	if answer.StopReason == ai.StopReasonError || answer.StopReason == ai.StopReasonAborted {
		return "", fmt.Errorf("ys agent: %s/%s: %s", chosen.Provider, chosen.ID, answer.ErrorMessage)
	}
	var text strings.Builder
	for _, block := range answer.Content {
		if content, ok := block.(ai.TextContent); ok {
			text.WriteString(content.Text)
		}
	}
	return text.String(), nil
}

func (a *Agent) completionModel(ctx context.Context, model string) (*ai.Model, error) {
	runtime := a.providers.Runtime()
	if provider, id, ok := strings.Cut(strings.TrimSpace(model), "/"); ok {
		if found := runtime.GetModel(provider, id); found != nil {
			return found, nil
		}
		return nil, fmt.Errorf("%w: %s is unknown", ErrNoModel, model)
	}
	if provider, id := a.defaultModel(); provider != "" && id != "" {
		if found := runtime.GetModel(provider, id); found != nil && runtime.HasConfiguredAuth(provider) {
			return found, nil
		}
	}
	available, err := runtime.GetAvailable(ctx)
	if err != nil {
		return nil, fmt.Errorf("list available models: %w", err)
	}
	if len(available) == 0 {
		return nil, ErrNoModel
	}
	return available[0], nil
}

// defaultModel reads the default model of the agent's settings, if any.
func (a *Agent) defaultModel() (provider, id string) {
	data, err := os.ReadFile(filepath.Join(a.opts.AgentDir, "settings.json"))
	if err != nil {
		return "", ""
	}
	var settings struct {
		DefaultProvider string `json:"defaultProvider"`
		DefaultModel    string `json:"defaultModel"`
	}
	if json.Unmarshal(data, &settings) != nil {
		return "", ""
	}
	return settings.DefaultProvider, settings.DefaultModel
}
