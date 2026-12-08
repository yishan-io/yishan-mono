// Package provider is the Yishan agent's model providers: the model runtime
// every session shares, the models it can run, provider credentials (API keys
// and subscription sign-ins) and the model catalogs.
package provider

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"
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
}

// InfoOf describes model; nil for no model.
func InfoOf(model *ai.Model) *ModelInfo {
	if model == nil {
		return nil
	}
	return &ModelInfo{
		Provider: model.ProviderMeta.ProviderID, ID: model.ID, Name: model.DisplayName,
		ContextWindow: model.Capabilities.ContextWindow, MaxOutputTokens: model.Capabilities.MaxOutputTokens,
		Reasoning: model.ProviderMeta.Reasoning, SupportsImages: model.Capabilities.SupportsImages,
	}
}

func modelsPath(agentDir string) string { return filepath.Join(agentDir, "models.json") }
