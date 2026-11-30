package daemon

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/adapter/cloud/session"
	"yishan/apps/cli/internal/platform/config"

	"github.com/spf13/viper"
)

func TestEnsureUserIDForAccountResolution_BackfillsFromWhoAmI(t *testing.T) {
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

	runtime := session.New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	ensureUserIDForAccountResolution(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_from_whoami" {
		t.Fatalf("user_id = %q, want %q", got, "user_from_whoami")
	}
}

func TestEnsureUserIDForAccountResolution_SwallowsWhoAmIError(t *testing.T) {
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

	runtime := session.New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	// Must not error — boot proceeds with the env-root fallback.
	ensureUserIDForAccountResolution(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "" {
		t.Fatalf("user_id = %q, want empty after failed backfill", got)
	}
}

func TestEnsureUserIDForAccountResolution_SkipsWhenUserIDPresent(t *testing.T) {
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

	runtime := session.New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "some-token",
		},
	})

	ensureUserIDForAccountResolution(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_known" {
		t.Fatalf("user_id = %q, want %q", got, "user_known")
	}
}

func TestEnsureUserIDForAccountResolution_RevalidatesEnvCredentialUserID(t *testing.T) {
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

	runtime := session.New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "env-token-b",
		},
	})

	ensureUserIDForAccountResolution(runtime, configPath)

	if got := config.ReadUserIDFromConfig(configPath); got != "user_from_whoami_v2" {
		t.Fatalf("user_id = %q, want revalidated %q", got, "user_from_whoami_v2")
	}
	if authHeader != "Bearer env-token-b" {
		t.Fatalf("WhoAmI auth = %q, want the live env token", authHeader)
	}
}

func TestEnsureUserIDForAccountResolution_KeepsStaleUserIDWhenRevalidationFails(t *testing.T) {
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

	runtime := session.New(&config.Config{
		ConfigPath: configPath,
		API: config.APIConfig{
			BaseURL: server.URL,
			Token:   "env-token-b",
		},
	})

	ensureUserIDForAccountResolution(runtime, configPath)

	// Boot proceeds with the previous user_id (env-root fallback semantics);
	// the revalidation is retried on the next boot.
	if got := config.ReadUserIDFromConfig(configPath); got != "user_old_env_account" {
		t.Fatalf("user_id = %q, want stale value preserved on failure", got)
	}
}
