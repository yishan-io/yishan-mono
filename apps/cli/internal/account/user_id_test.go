package account

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/platform/config"

	"github.com/spf13/viper"
)

func TestPersistAuthTokensWritesUserIDWhenProvided(t *testing.T) {
	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	cfg := &config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL:               "https://api.yishan.io",
			Token:                 "access-token",
			RefreshToken:          "refresh-token",
			AccessTokenExpiresAt:  "2026-05-11T10:10:00Z",
			RefreshTokenExpiresAt: "2026-05-11T11:10:00Z",
		},
	}
	session := New(cfg)

	if err := session.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           cfg.API.Token,
		RefreshToken:          cfg.API.RefreshToken,
		AccessTokenExpiresAt:  cfg.API.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: cfg.API.RefreshTokenExpiresAt,
		UserID:                "user_123",
	}); err != nil {
		t.Fatalf("persist with user id: %v", err)
	}

	if cfg.UserID != "user_123" {
		t.Fatalf("in-memory UserID = %q, want %q", cfg.UserID, "user_123")
	}
	stored := loadConfigForTest(t, configPath)
	if got := stored.GetString(config.KeyUserID); got != "user_123" {
		t.Fatalf("persisted user_id = %q, want %q", got, "user_123")
	}
}

func TestPersistAuthTokensKeepsUserIDWhenUpdateOmitsIt(t *testing.T) {
	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	cfg := &config.Config{
		ConfigPath: configPath,
		UserID:     "user_123",
		API: config.APIConfig{
			BaseURL:               "https://api.yishan.io",
			Token:                 "access-token",
			RefreshToken:          "refresh-token",
			AccessTokenExpiresAt:  "2026-05-11T10:10:00Z",
			RefreshTokenExpiresAt: "2026-05-11T11:10:00Z",
		},
	}
	session := New(cfg)

	// Seed the file with a known user_id first (as a prior login would).
	if err := session.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           cfg.API.Token,
		RefreshToken:          cfg.API.RefreshToken,
		AccessTokenExpiresAt:  cfg.API.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: cfg.API.RefreshTokenExpiresAt,
		UserID:                "user_123",
	}); err != nil {
		t.Fatalf("seed user id: %v", err)
	}

	// A token refresh update carries no user_id and must not wipe it.
	if err := session.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           "new-access",
		RefreshToken:          "new-refresh",
		AccessTokenExpiresAt:  "2026-05-12T10:10:00Z",
		RefreshTokenExpiresAt: "2026-05-12T11:10:00Z",
	}); err != nil {
		t.Fatalf("persist refresh update: %v", err)
	}

	if cfg.UserID != "user_123" {
		t.Fatalf("in-memory UserID = %q, want %q", cfg.UserID, "user_123")
	}
	stored := loadConfigForTest(t, configPath)
	if got := stored.GetString(config.KeyUserID); got != "user_123" {
		t.Fatalf("persisted user_id = %q, want %q", got, "user_123")
	}
}

func TestClearAuthStateClearsUserID(t *testing.T) {
	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	cfg := &config.Config{
		ConfigPath: configPath,
		UserID:     "user_123",
		API: config.APIConfig{
			BaseURL:               "https://api.yishan.io",
			Token:                 "access-token",
			RefreshToken:          "refresh-token",
			AccessTokenExpiresAt:  "2026-05-11T10:10:00Z",
			RefreshTokenExpiresAt: "2026-05-11T11:10:00Z",
		},
	}
	session := New(cfg)

	if err := session.PersistAuthTokens(cloudapi.TokenUpdate{
		AccessToken:           cfg.API.Token,
		RefreshToken:          cfg.API.RefreshToken,
		AccessTokenExpiresAt:  cfg.API.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: cfg.API.RefreshTokenExpiresAt,
		UserID:                "user_123",
	}); err != nil {
		t.Fatalf("seed user id: %v", err)
	}

	if err := session.ClearAuthState(); err != nil {
		t.Fatalf("clear auth state: %v", err)
	}

	if cfg.UserID != "" {
		t.Fatalf("in-memory UserID = %q, want cleared", cfg.UserID)
	}
	stored := loadConfigForTest(t, configPath)
	if got := stored.GetString(config.KeyUserID); got != "" {
		t.Fatalf("persisted user_id = %q, want cleared", got)
	}
}

func TestEnsureUserID_BackfillsFromWhoAmI(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/me" {
			t.Fatalf("path = %q, want /me", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"user":{"id":"user_from_whoami","email":"a@example.com","name":"A"}}`))
	}))
	defer server.Close()

	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyAPIToken, "some-token")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}

	runtime := New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	EnsureUserID(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_from_whoami" {
		t.Fatalf("user_id = %q, want %q", got, "user_from_whoami")
	}
}

func TestEnsureUserID_SwallowsWhoAmIError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer server.Close()

	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyAPIToken, "some-token")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}

	runtime := New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	// Must not error — boot proceeds with the env-root fallback.
	EnsureUserID(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "" {
		t.Fatalf("user_id = %q, want empty after failed backfill", got)
	}
}

func TestEnsureUserID_SkipsWhenUserIDPresent(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("WhoAmI should not be called when user_id is already known with stored tokens")
	}))
	defer server.Close()

	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyAPIToken, "some-token")
		cfg.Set(config.KeyUserID, "user_known")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}

	runtime := New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	EnsureUserID(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_known" {
		t.Fatalf("user_id = %q, want %q", got, "user_known")
	}
}

func TestEnsureUserID_RevalidatesEnvCredentialUserID(t *testing.T) {
	var authHeader string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/me" {
			t.Fatalf("path = %q, want /me", r.URL.Path)
		}
		authHeader = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"user":{"id":"user_from_whoami_v2","email":"b@example.com","name":"B"}}`))
	}))
	defer server.Close()

	// A user_id backfilled from a previous env credential: the file holds no
	// tokens, so the daemon must revalidate against the live env token instead
	// of pinning the previous env account's data dir.
	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "user_old_env_account")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}

	runtime := New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "env-token-b",
		},
	})

	EnsureUserID(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_from_whoami_v2" {
		t.Fatalf("user_id = %q, want revalidated %q", got, "user_from_whoami_v2")
	}
	if authHeader != "Bearer env-token-b" {
		t.Fatalf("WhoAmI auth = %q, want the live env token", authHeader)
	}
}

func TestEnsureUserID_KeepsStaleUserIDWhenRevalidationFails(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer server.Close()

	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(configPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "user_old_env_account")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}

	runtime := New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "env-token-b",
		},
	})

	EnsureUserID(runtime, configPath)

	// Boot proceeds with the previous user_id (env-root fallback semantics);
	// the revalidation is retried on the next boot.
	if got := config.ReadUserIDFromConfig(configPath); got != "user_old_env_account" {
		t.Fatalf("user_id = %q, want stale value preserved on failure", got)
	}
}
