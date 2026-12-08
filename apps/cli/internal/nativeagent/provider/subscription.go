package provider

import (
	"context"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
)

// CodexProviderID is the provider of the ChatGPT (Codex) subscription sign-in.
const CodexProviderID = "openai-codex"

// ErrNoSubscription is returned when a provider has no subscription sign-in:
// none at all, or an API key.
var ErrNoSubscription = errors.New("ys providers: no subscription sign-in")

// CodexSignIn returns a current access token of the ChatGPT subscription
// sign-in, refreshed when it expired, and the ChatGPT account id it carries,
// so the account's usage can be read with the agent's own sign-in.
func (s *Service) CodexSignIn(ctx context.Context) (accessToken, accountID string, err error) {
	credential, err := s.credentials.Read(ctx, CodexProviderID)
	if err != nil {
		return "", "", fmt.Errorf("read %s credential: %w", CodexProviderID, err)
	}
	if credential == nil || credential.Type != ai.CredentialOAuth {
		return "", "", ErrNoSubscription
	}
	auth, err := s.models.GetAuth(ctx, CodexProviderID)
	if err != nil {
		return "", "", fmt.Errorf("resolve %s sign-in: %w", CodexProviderID, err)
	}
	if auth == nil || auth.Auth.APIKey == "" {
		return "", "", ErrNoSubscription
	}
	return auth.Auth.APIKey, ai.CodexAccountID(auth.Auth.APIKey), nil
}

// DeepSeekProviderID is the builtin DeepSeek provider.
const DeepSeekProviderID = "deepseek"

// ErrNoAPIKey is returned when the agent holds no API key for a provider.
var ErrNoAPIKey = errors.New("ys providers: no api key")

// DeepSeekKey returns the DeepSeek API key stored for the agent, resolving a
// reference such as $DEEPSEEK_API_KEY, so the account's balance can be read
// with the agent's own key. A key only in the environment, never saved in
// Yishan, does not count.
func (s *Service) DeepSeekKey(ctx context.Context) (string, error) {
	credential, err := s.credentials.Read(ctx, DeepSeekProviderID)
	if err != nil {
		return "", fmt.Errorf("read %s credential: %w", DeepSeekProviderID, err)
	}
	if credential == nil || credential.Type != ai.CredentialAPIKey {
		return "", ErrNoAPIKey
	}
	auth, err := s.models.GetAuth(ctx, DeepSeekProviderID)
	if err != nil {
		return "", fmt.Errorf("resolve %s api key: %w", DeepSeekProviderID, err)
	}
	if auth == nil || auth.Auth.APIKey == "" {
		return "", ErrNoAPIKey
	}
	return auth.Auth.APIKey, nil
}
