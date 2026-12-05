// Package account owns cloud authentication state: the cloud API client,
// token persistence and refresh, and auth status.
package account

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"yishan/apps/cli/internal/account/login"
	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/platform/config"

	"github.com/spf13/viper"
)

var ErrAuthStateChanged = errors.New("auth state changed")

type Session struct {
	mu             sync.RWMutex
	appCfg         *config.Config
	authGeneration uint64
	// authChanged is closed when the credentials change; nil until asked for.
	authChanged chan struct{}

	loginMu      sync.Mutex
	pendingLogin *login.Pending
}

func New(cfg *config.Config) *Session {
	return &Session{appCfg: cfg}
}

const accessTokenEarlyRefreshWindow = 30 * time.Second

func (r *Session) APIClient() *cloudapi.Client {
	r.mu.RLock()
	if r.appCfg == nil {
		r.mu.RUnlock()
		return cloudapi.NewRuntimeClient(&config.Config{})
	}
	generation := r.authGeneration
	apiConfig := r.appCfg.API
	r.mu.RUnlock()

	client := cloudapi.NewClient(
		apiConfig.BaseURL,
		apiConfig.Token,
		apiConfig.RefreshToken,
		apiConfig.AccessTokenExpiresAt,
		apiConfig.RefreshTokenExpiresAt,
		func(update cloudapi.TokenUpdate) error {
			return r.persistRefreshedAuthTokens(generation, update)
		},
	)
	client.SetOnPermanentRefreshFailure(func() error {
		return r.clearAuthStateAtGeneration(generation)
	})
	return client
}

// AuthChanged returns a channel that is closed at the next sign-in, sign-out
// or reload of the credentials. Ask again for the change after that.
func (r *Session) AuthChanged() <-chan struct{} {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.authChanged == nil {
		r.authChanged = make(chan struct{})
	}
	return r.authChanged
}

// bumpAuthGenerationLocked invalidates the clients of the old credentials and
// tells whoever waits on AuthChanged.
func (r *Session) bumpAuthGenerationLocked() {
	r.authGeneration++
	if r.authChanged != nil {
		close(r.authChanged)
		r.authChanged = nil
	}
}

func (r *Session) APIConfigured() bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.appCfg != nil && r.appCfg.API.BaseURL != "" && r.appCfg.API.Token != ""
}

func (r *Session) APIToken() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if r.appCfg == nil {
		return ""
	}
	return r.appCfg.API.Token
}

func (r *Session) PersistAuthTokens(update cloudapi.TokenUpdate) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.appCfg == nil || r.appCfg.ConfigPath == "" {
		return fmt.Errorf("runtime config is not initialized")
	}

	if shouldRejectStaleTokenUpdate(r.appCfg, update) {
		return nil
	}

	return r.persistAuthTokensLocked(update, true)
}

func (r *Session) persistRefreshedAuthTokens(generation uint64, update cloudapi.TokenUpdate) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.appCfg == nil || r.authGeneration != generation {
		return ErrAuthStateChanged
	}
	if shouldRejectStaleTokenUpdate(r.appCfg, update) {
		return nil
	}
	return r.persistAuthTokensLocked(update, false)
}

func (r *Session) persistAuthTokensLocked(update cloudapi.TokenUpdate, invalidateClients bool) error {
	if err := config.UpdateFile(r.appCfg.ConfigPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyAPIBaseURL, r.appCfg.API.BaseURL)
		cfg.Set(config.KeyAPIToken, update.AccessToken)
		cfg.Set(config.KeyAPIRefreshToken, update.RefreshToken)
		cfg.Set(config.KeyAPIAccessTokenExpiresAt, update.AccessTokenExpiresAt)
		cfg.Set(config.KeyAPIRefreshTokenExpiresAt, update.RefreshTokenExpiresAt)
	}); err != nil {
		return fmt.Errorf("persist auth tokens: %w", err)
	}

	r.appCfg.API.Token = update.AccessToken
	r.appCfg.API.RefreshToken = update.RefreshToken
	r.appCfg.API.AccessTokenExpiresAt = update.AccessTokenExpiresAt
	r.appCfg.API.RefreshTokenExpiresAt = update.RefreshTokenExpiresAt
	if invalidateClients {
		r.bumpAuthGenerationLocked()
	}
	return nil
}

func shouldRejectStaleTokenUpdate(cfg *config.Config, incoming cloudapi.TokenUpdate) bool {
	currentRefreshExpiry, currentRefreshOK := cloudapi.ParseExpiry(cfg.API.RefreshTokenExpiresAt)
	incomingRefreshExpiry, incomingRefreshOK := cloudapi.ParseExpiry(incoming.RefreshTokenExpiresAt)
	if currentRefreshOK && incomingRefreshOK && incomingRefreshExpiry.Before(currentRefreshExpiry) {
		return true
	}

	currentAccessExpiry, currentAccessOK := cloudapi.ParseExpiry(cfg.API.AccessTokenExpiresAt)
	incomingAccessExpiry, incomingAccessOK := cloudapi.ParseExpiry(incoming.AccessTokenExpiresAt)
	if currentAccessOK && incomingAccessOK && incomingAccessExpiry.Before(currentAccessExpiry) {
		return true
	}

	return false
}

func (r *Session) GetAccessToken() (accessToken string, accessTokenExpiresAt string, err error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if r.appCfg == nil || r.appCfg.API.Token == "" {
		return "", "", fmt.Errorf("not authenticated")
	}
	return r.appCfg.API.Token, r.appCfg.API.AccessTokenExpiresAt, nil
}

func (r *Session) EnsureFreshAccessToken() (accessToken string, accessTokenExpiresAt string, err error) {
	r.mu.RLock()
	if r.appCfg == nil {
		r.mu.RUnlock()
		return "", "", fmt.Errorf("not authenticated")
	}
	apiConfig := r.appCfg.API
	r.mu.RUnlock()
	if apiConfig.Token == "" {
		return "", "", fmt.Errorf("not authenticated")
	}

	expiry, ok := cloudapi.ParseExpiry(apiConfig.AccessTokenExpiresAt)
	if ok && time.Now().Before(expiry.Add(-accessTokenEarlyRefreshWindow)) {
		return apiConfig.Token, apiConfig.AccessTokenExpiresAt, nil
	}

	client := r.APIClient()
	if _, whoAmIErr := client.WhoAmI(); whoAmIErr != nil {
		return r.handleAccessTokenRefreshFailure(whoAmIErr)
	}

	r.mu.RLock()
	if r.appCfg == nil {
		r.mu.RUnlock()
		return "", "", fmt.Errorf("not authenticated after refresh")
	}
	apiConfig = r.appCfg.API
	r.mu.RUnlock()
	if apiConfig.Token == "" {
		return "", "", fmt.Errorf("not authenticated after refresh")
	}
	return apiConfig.Token, apiConfig.AccessTokenExpiresAt, nil
}

func (r *Session) handleAccessTokenRefreshFailure(refreshErr error) (string, string, error) {
	var tokenErr *cloudapi.TokenRefreshError
	if errors.As(refreshErr, &tokenErr) && tokenErr.Permanent {
		return "", "", fmt.Errorf("token refresh failed: %w", refreshErr)
	}

	r.mu.RLock()
	if r.appCfg == nil {
		r.mu.RUnlock()
		return "", "", fmt.Errorf("token refresh failed: %w", refreshErr)
	}
	apiConfig := r.appCfg.API
	r.mu.RUnlock()
	if apiConfig.Token != "" {
		return apiConfig.Token, apiConfig.AccessTokenExpiresAt, nil
	}
	return "", "", fmt.Errorf("token refresh failed: %w", refreshErr)
}

func (r *Session) CheckAuthStatus() (authenticated bool, expiresAt string, err error) {
	if !r.APIConfigured() {
		return false, "", nil
	}
	client := r.APIClient()
	if _, whoAmIErr := client.WhoAmI(); whoAmIErr != nil {
		var tokenErr *cloudapi.TokenRefreshError
		if errors.As(whoAmIErr, &tokenErr) {
			return false, "", nil
		}
		token, exp, tokenReadErr := r.GetAccessToken()
		_ = token
		if tokenReadErr != nil {
			return false, "", nil
		}
		return true, exp, nil
	}
	token, exp, _ := r.GetAccessToken()
	_ = token
	return true, exp, nil
}

func (r *Session) ClearAuthState() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.clearAuthStateLocked()
}

func (r *Session) clearAuthStateAtGeneration(generation uint64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.appCfg == nil || r.authGeneration != generation {
		return nil
	}
	return r.clearAuthStateLocked()
}

func (r *Session) clearAuthStateLocked() error {
	if r.appCfg == nil {
		return nil
	}
	if r.appCfg.ConfigPath != "" {
		if err := config.UpdateFile(r.appCfg.ConfigPath, func(cfg *viper.Viper) {
			cfg.Set(config.KeyAPIToken, "")
			cfg.Set(config.KeyAPIRefreshToken, "")
			cfg.Set(config.KeyAPIAccessTokenExpiresAt, "")
			cfg.Set(config.KeyAPIRefreshTokenExpiresAt, "")
		}); err != nil {
			return fmt.Errorf("clear persisted auth state: %w", err)
		}
	}

	r.appCfg.API.Token = ""
	r.appCfg.API.RefreshToken = ""
	r.appCfg.API.AccessTokenExpiresAt = ""
	r.appCfg.API.RefreshTokenExpiresAt = ""
	r.bumpAuthGenerationLocked()
	return nil
}

func (r *Session) ReloadAuthConfig() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.appCfg == nil || r.appCfg.ConfigPath == "" {
		return fmt.Errorf("runtime config is not initialized")
	}

	v := viper.New()
	v.SetConfigFile(r.appCfg.ConfigPath)
	v.SetConfigType("yaml")
	if err := v.ReadInConfig(); err != nil {
		return fmt.Errorf("read config: %w", err)
	}

	r.appCfg.API.Token = v.GetString(config.KeyAPIToken)
	r.appCfg.API.RefreshToken = v.GetString(config.KeyAPIRefreshToken)
	r.appCfg.API.AccessTokenExpiresAt = v.GetString(config.KeyAPIAccessTokenExpiresAt)
	r.appCfg.API.RefreshTokenExpiresAt = v.GetString(config.KeyAPIRefreshTokenExpiresAt)
	r.appCfg.API.BaseURL = v.GetString(config.KeyAPIBaseURL)
	r.bumpAuthGenerationLocked()

	return nil
}
