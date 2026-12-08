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
