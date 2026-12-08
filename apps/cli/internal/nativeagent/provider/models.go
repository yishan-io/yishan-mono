package provider

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"
)

// ErrInvalidAPIKey is returned by SaveAPIKey for a blank provider or key.
var ErrInvalidAPIKey = errors.New("ys providers: provider and key are required")

// Models returns the models whose provider has usable credentials, sorted by
// provider then id.
func (s *Service) Models(ctx context.Context) ([]ModelInfo, error) {
	available, err := s.models.GetAvailable(ctx)
	if err != nil {
		return nil, fmt.Errorf("list available models: %w", err)
	}
	endpoints := s.customEndpointNames()
	out := make([]ModelInfo, 0, len(available))
	for _, model := range available {
		info := *InfoOf(model)
		info.ProviderName, info.Custom = endpoints[info.Provider]
		out = append(out, info)
	}
	slices.SortFunc(
		out,
		func(a, b ModelInfo) int { return cmp.Or(cmp.Compare(a.Provider, b.Provider), cmp.Compare(a.ID, b.ID)) },
	)
	return out, nil
}

// RefreshModels refreshes the provider model catalogs, using the network when
// the host allows it. Per-provider failures are logged, not returned: the
// cached catalog stays usable.
func (s *Service) RefreshModels(ctx context.Context) error {
	allow := s.allowNetwork
	result := s.models.Refresh(ctx, ai.ModelsRefreshOptions{AllowNetwork: &allow})
	if result.Aborted {
		return fmt.Errorf("refresh models: %w", context.Cause(ctx))
	}
	for provider, err := range result.Errors {
		log.Warn().Err(err).Str("provider", provider).Msg("ys providers: model catalog refresh failed")
	}
	return nil
}

// Provider is a model provider and whether it has a credential.
type Provider struct {
	ID         string
	Name       string
	Configured bool
	// Type is "api_key" or "oauth" for a stored credential; empty when the
	// provider is configured another way (an environment variable) or not at all.
	Type string
	// OAuth says the provider has a sign-in (Login); Subscription says that
	// sign-in is a paid subscription such as ChatGPT Plus/Pro.
	OAuth, Subscription bool
	// Custom says the provider is a custom endpoint (see Endpoints), whose
	// key is managed with the endpoint.
	Custom bool
}

// List lists every known provider, configured ones first.
func (s *Service) List(ctx context.Context) ([]Provider, error) {
	stored, err := s.credentials.List(ctx)
	if err != nil {
		return nil, fmt.Errorf("list credentials: %w", err)
	}
	types := make(map[string]string, len(stored))
	for _, info := range stored {
		types[info.ProviderID] = string(info.Type)
	}
	custom := s.customEndpointNames()
	byID := map[string]Provider{}
	for _, provider := range s.models.GetProviders() {
		byID[provider.ID] = withSignIn(
			Provider{
				ID:         provider.ID,
				Name:       provider.Name,
				Configured: s.models.GetProviderAuthStatus(provider.ID).Configured,
				Type:       types[provider.ID],
				Custom:     custom[provider.ID] != "",
			},
		)
	}
	for id, kind := range types { // a credential for a provider the catalog does not know
		if _, known := byID[id]; !known {
			byID[id] = withSignIn(Provider{ID: id, Name: id, Configured: true, Type: kind, Custom: custom[id] != ""})
		}
	}
	out := slices.Collect(maps.Values(byID))
	slices.SortFunc(out, func(a, b Provider) int {
		switch {
		case a.Configured && !b.Configured:
			return -1
		case !a.Configured && b.Configured:
			return 1
		}
		return cmp.Compare(a.ID, b.ID)
	})
	return out, nil
}

// withSignIn records whether provider has a subscription sign-in.
func withSignIn(provider Provider) Provider {
	oauth, ok := ai.GetOAuthProvider(provider.ID)
	if !ok {
		return provider
	}
	provider.OAuth = true
	if flagged, ok := oauth.(interface{ IsSubscription() bool }); ok {
		provider.Subscription = flagged.IsSubscription()
	}
	return provider
}

// SaveAPIKey stores an API key through the model runtime's login, so the
// runtime's view of configured providers updates at once. key may be a
// configuration value such as $DEEPSEEK_API_KEY. env adds provider-scoped
// variables to the stored credential.
func (s *Service) SaveAPIKey(ctx context.Context, provider, key string, env map[string]string) error {
	provider, key = strings.TrimSpace(provider), strings.TrimSpace(key)
	if provider == "" || key == "" {
		return ErrInvalidAPIKey
	}
	interaction := ai.AuthInteraction{Prompt: func(context.Context, ai.AuthPrompt) (string, error) { return key, nil }}
	if _, err := s.models.Login(ctx, provider, ai.CredentialAPIKey, interaction); err != nil {
		return fmt.Errorf("save api key for %s: %w", provider, err)
	}
	if len(env) == 0 {
		return nil
	}
	_, err := s.credentials.Modify(ctx, provider, func(current *ai.Credential) (*ai.Credential, error) {
		if current == nil {
			return nil, fmt.Errorf("credential for %s disappeared after login", provider)
		}
		next := *current
		next.Env = maps.Clone(env)
		return &next, nil
	})
	if err != nil {
		return fmt.Errorf("save env for %s: %w", provider, err)
	}
	return nil
}

// Remove deletes provider's stored credential.
func (s *Service) Remove(ctx context.Context, provider string) error {
	if err := s.models.Logout(ctx, strings.TrimSpace(provider)); err != nil {
		return fmt.Errorf("remove provider %s: %w", provider, err)
	}
	return nil
}
