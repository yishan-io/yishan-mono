// Package provider is the Yishan agent's model providers: the model runtime
// every session shares, the models it can run, provider credentials (API keys
// and subscription sign-ins) and the model catalogs.
package provider

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding"
)

// Options configures a Service.
type Options struct {
	// AgentDir holds the model catalog files.
	AgentDir string
	// Credentials is the provider credential store. Nil selects an empty
	// in-memory store.
	Credentials ai.CredentialStore
	// AllowNetwork lets RefreshModels fetch catalogs over the network.
	AllowNetwork bool
	// DeviceID identifies this installation to sign-ins that ask for one
	// (OpenAI's agent host id). Empty sends none.
	DeviceID string
}

// Service owns the model runtime every session shares.
type Service struct {
	models       *coding.ModelRuntime
	credentials  ai.CredentialStore
	allowNetwork bool
	deviceID     string
	// modelsPath is models.json, where custom endpoints are defined.
	modelsPath string
	// endpointMu serialises custom endpoint edits of models.json.
	endpointMu sync.Mutex
}

// New creates the shared model runtime from the cached catalogs.
func New(ctx context.Context, opts Options) (*Service, error) {
	if opts.Credentials == nil {
		opts.Credentials = ai.NewInMemoryCredentialStore()
	}
	models, err := createModelRuntime(ctx, opts)
	if err != nil {
		return nil, err
	}
	return &Service{
		models:       models,
		credentials:  opts.Credentials,
		allowNetwork: opts.AllowNetwork,
		deviceID:     opts.DeviceID,
		modelsPath:   modelsPath(opts.AgentDir),
	}, nil
}

// Runtime is the model runtime sessions are built on.
func (s *Service) Runtime() *coding.ModelRuntime { return s.models }

// Close releases the model runtime.
func (s *Service) Close() { s.models.Close() }

// createModelRuntime restores the cached model catalogs without touching the
// network, so creating a host never waits on a provider; RefreshModels fetches
// fresh catalogs later when the host allows network access.
func createModelRuntime(ctx context.Context, opts Options) (*coding.ModelRuntime, error) {
	restoreCache := true
	path := new(modelsPath(opts.AgentDir))
	models, err := coding.CreateModelRuntime(ctx, coding.CreateModelRuntimeOptions{
		Credentials:     opts.Credentials,
		ModelsPath:      &path,
		ModelsStorePath: filepath.Join(opts.AgentDir, "models-store.json"),
		RefreshOnCreate: &restoreCache,
	})
	if err != nil {
		return nil, fmt.Errorf("create model runtime: %w", err)
	}
	return models, nil
}

// ModelInfo describes a model the agent can run.
type ModelInfo struct {
	Provider        string
	ID              string
	Name            string
	ContextWindow   int
	MaxOutputTokens int
	Reasoning       bool
	SupportsImages  bool
	// Custom says the model is served by a custom endpoint; ProviderName is
	// then the endpoint's name.
	Custom       bool
	ProviderName string
	// ThinkingLevels are the canonical levels the model accepts, in order;
	// ThinkingLevelLabels names a level by the provider's value where it
	// differs from the canonical name.
	ThinkingLevels      []string
	ThinkingLevelLabels map[string]string
}

// InfoOf describes model; nil for no model.
func InfoOf(model *ai.Model) *ModelInfo {
	if model == nil {
		return nil
	}
	var thinkingLevels []string
	for _, level := range ai.GetSupportedThinkingLevels(model) {
		thinkingLevels = append(thinkingLevels, string(level))
	}
	return &ModelInfo{
		Provider: model.ProviderMeta.ProviderID, ID: model.ID, Name: model.DisplayName,
		ContextWindow: model.Capabilities.ContextWindow, MaxOutputTokens: model.Capabilities.MaxOutputTokens,
		Reasoning: model.ProviderMeta.Reasoning, SupportsImages: model.Capabilities.SupportsImages,
		ThinkingLevels: thinkingLevels, ThinkingLevelLabels: thinkingLevelLabels(model, thinkingLevels),
	}
}

// thinkingLevelLabels maps each of levels whose provider value differs from
// its canonical name to that value; nil when none differs.
func thinkingLevelLabels(model *ai.Model, levels []string) map[string]string {
	var labels map[string]string
	for _, level := range levels {
		mapped := model.ThinkingLevelMap[ai.ModelThinkingLevel(level)]
		if mapped == nil || *mapped == level {
			continue
		}
		if labels == nil {
			labels = map[string]string{}
		}
		labels[level] = *mapped
	}
	return labels
}

func modelsPath(agentDir string) string { return filepath.Join(agentDir, "models.json") }
