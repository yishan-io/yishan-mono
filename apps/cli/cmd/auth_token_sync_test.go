package cmd

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"github.com/spf13/viper"
	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

type mockDaemonAuthSyncRPCClient struct {
	call func(ctx context.Context, method string, params any, out any) error
}

func (m *mockDaemonAuthSyncRPCClient) Call(ctx context.Context, method string, params any, out any) error {
	return m.call(ctx, method, params, out)
}

func TestSyncDaemonAuthTokensCallsPersistMethodWhenDaemonIsRunning(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalNewClient := newDaemonRPCClientForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		newDaemonRPCClientForAuthSync = originalNewClient
	}()

	appConfig.ConfigPath = filepath.Join(t.TempDir(), "credential.yaml")
	findDaemonForAuthSync = func(configPath string) (string, error) {
		if configPath != appConfig.ConfigPath {
			t.Fatalf("configPath = %q, want %q", configPath, appConfig.ConfigPath)
		}
		return "ws://127.0.0.1:65072/ws", nil
	}

	update := cloudapi.TokenUpdate{
		AccessToken:           "fresh-access",
		RefreshToken:          "fresh-refresh",
		AccessTokenExpiresAt:  "2026-06-29T00:00:00Z",
		RefreshTokenExpiresAt: "2026-06-30T00:00:00Z",
	}
	newDaemonRPCClientForAuthSync = func(wsURL string) daemonAuthSyncRPCClient {
		if wsURL != "ws://127.0.0.1:65072/ws" {
			t.Fatalf("wsURL = %q, want %q", wsURL, "ws://127.0.0.1:65072/ws")
		}
		return &mockDaemonAuthSyncRPCClient{call: func(ctx context.Context, method string, params any, out any) error {
			if method != rpc.MethodAppPersistAuthTokens {
				t.Fatalf("method = %q, want %q", method, rpc.MethodAppPersistAuthTokens)
			}
			gotUpdate, ok := params.(cloudapi.TokenUpdate)
			if !ok {
				t.Fatalf("params type = %T, want cloudapi.TokenUpdate", params)
			}
			if gotUpdate != update {
				t.Fatalf("params = %#v, want %#v", gotUpdate, update)
			}
			result, ok := out.(*map[string]bool)
			if !ok {
				t.Fatalf("out type = %T, want *map[string]bool", out)
			}
			*result = map[string]bool{"ok": true}
			return nil
		}}
	}

	handled, err := syncDaemonAuthTokens(context.Background(), update)
	if err != nil {
		t.Fatalf("syncDaemonAuthTokens: %v", err)
	}
	if !handled {
		t.Fatal("handled = false, want true")
	}
}

func TestSyncDaemonAuthTokensSkipsWhenDaemonStateFileIsMissing(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalNewClient := newDaemonRPCClientForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		newDaemonRPCClientForAuthSync = originalNewClient
	}()

	appConfig.ConfigPath = filepath.Join(t.TempDir(), "credential.yaml")
	findDaemonForAuthSync = func(configPath string) (string, error) {
		return "", daemonctl.ErrNotRunning
	}
	newDaemonRPCClientForAuthSync = func(wsURL string) daemonAuthSyncRPCClient {
		t.Fatal("newDaemonRPCClientForAuthSync should not be called")
		return nil
	}

	handled, err := syncDaemonAuthTokens(context.Background(), cloudapi.TokenUpdate{AccessToken: "fresh-access"})
	if err != nil {
		t.Fatalf("syncDaemonAuthTokens: %v", err)
	}
	if handled {
		t.Fatal("handled = true, want false")
	}
}

func TestSyncDaemonAuthTokensReturnsClientErrorWhenDaemonSyncFails(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalNewClient := newDaemonRPCClientForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		newDaemonRPCClientForAuthSync = originalNewClient
	}()

	appConfig.ConfigPath = filepath.Join(t.TempDir(), "credential.yaml")
	findDaemonForAuthSync = func(configPath string) (string, error) {
		return "ws://127.0.0.1:65072/ws", nil
	}
	newDaemonRPCClientForAuthSync = func(wsURL string) daemonAuthSyncRPCClient {
		return &mockDaemonAuthSyncRPCClient{call: func(ctx context.Context, method string, params any, out any) error {
			return errors.New("boom")
		}}
	}

	handled, err := syncDaemonAuthTokens(context.Background(), cloudapi.TokenUpdate{AccessToken: "fresh-access"})
	if !handled {
		t.Fatal("handled = false, want true")
	}
	if err == nil || err.Error() != "sync daemon auth tokens: boom" {
		t.Fatalf("err = %v, want sync error", err)
	}
}

func TestPersistAuthTokensForLoginUsesDaemonSyncWithoutLocalPersistence(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalNewClient := newDaemonRPCClientForAuthSync
	originalLocalPersist := persistAuthTokensLocallyForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		newDaemonRPCClientForAuthSync = originalNewClient
		persistAuthTokensLocallyForAuthSync = originalLocalPersist
	}()

	appConfig.ConfigPath = filepath.Join(t.TempDir(), "credential.yaml")
	findDaemonForAuthSync = func(configPath string) (string, error) {
		return "ws://127.0.0.1:65072/ws", nil
	}
	persistAuthTokensLocallyForAuthSync = func(update cloudapi.TokenUpdate) error {
		t.Fatal("persistAuthTokensLocallyForAuthSync should not be called")
		return nil
	}
	newDaemonRPCClientForAuthSync = func(wsURL string) daemonAuthSyncRPCClient {
		return &mockDaemonAuthSyncRPCClient{call: func(ctx context.Context, method string, params any, out any) error {
			result := out.(*map[string]bool)
			*result = map[string]bool{"ok": true}
			return nil
		}}
	}

	update := cloudapi.TokenUpdate{AccessToken: "fresh-access", RefreshToken: "fresh-refresh"}
	result, err := persistAuthTokensForLogin(context.Background(), update)
	if err != nil {
		t.Fatalf("persistAuthTokensForLogin: %v", err)
	}
	if result.Warning != nil {
		t.Fatalf("Warning = %v, want nil", result.Warning)
	}
	if appConfig.API.Token != update.AccessToken || appConfig.API.RefreshToken != update.RefreshToken {
		t.Fatalf("appConfig API = %#v, want access/refresh tokens updated", appConfig.API)
	}
}

func TestPersistAuthTokensForLoginWritesUserIDLocally(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalLocalPersist := persistAuthTokensLocallyForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		persistAuthTokensLocallyForAuthSync = originalLocalPersist
	}()

	configPath := filepath.Join(t.TempDir(), "credential.yaml")
	appConfig.ConfigPath = configPath
	findDaemonForAuthSync = func(configPath string) (string, error) {
		return "", daemonctl.ErrNotRunning
	}

	update := cloudapi.TokenUpdate{AccessToken: "access", RefreshToken: "refresh", UserID: "user_123"}
	if _, err := persistAuthTokensForLogin(context.Background(), update); err != nil {
		t.Fatalf("persistAuthTokensForLogin: %v", err)
	}

	v := viper.New()
	v.SetConfigFile(configPath)
	v.SetConfigType("yaml")
	if err := v.ReadInConfig(); err != nil {
		t.Fatalf("read config: %v", err)
	}
	if got := v.GetString(config.KeyUserID); got != "user_123" {
		t.Fatalf("persisted user_id = %q, want %q", got, "user_123")
	}
	if appConfig.UserID != "user_123" {
		t.Fatalf("in-memory UserID = %q, want %q", appConfig.UserID, "user_123")
	}
}

func TestPersistAuthTokensForLoginFallsBackToLocalPersistenceOnDaemonSyncError(t *testing.T) {
	originalAppConfig := appConfig
	originalFindDaemon := findDaemonForAuthSync
	originalNewClient := newDaemonRPCClientForAuthSync
	originalLocalPersist := persistAuthTokensLocallyForAuthSync
	defer func() {
		appConfig = originalAppConfig
		findDaemonForAuthSync = originalFindDaemon
		newDaemonRPCClientForAuthSync = originalNewClient
		persistAuthTokensLocallyForAuthSync = originalLocalPersist
	}()

	appConfig.ConfigPath = filepath.Join(t.TempDir(), "credential.yaml")
	findDaemonForAuthSync = func(configPath string) (string, error) {
		return "ws://127.0.0.1:65072/ws", nil
	}
	newDaemonRPCClientForAuthSync = func(wsURL string) daemonAuthSyncRPCClient {
		return &mockDaemonAuthSyncRPCClient{call: func(ctx context.Context, method string, params any, out any) error {
			return errors.New("boom")
		}}
	}
	var persistedUpdate cloudapi.TokenUpdate
	persistAuthTokensLocallyForAuthSync = func(update cloudapi.TokenUpdate) error {
		persistedUpdate = update
		applyAuthTokenUpdate(update)
		return nil
	}

	update := cloudapi.TokenUpdate{AccessToken: "fresh-access"}
	result, err := persistAuthTokensForLogin(context.Background(), update)
	if err != nil {
		t.Fatalf("persistAuthTokensForLogin: %v", err)
	}
	if result.Warning == nil || result.Warning.Error() != "sync daemon auth tokens: boom" {
		t.Fatalf("Warning = %v, want sync daemon auth tokens warning", result.Warning)
	}
	if persistedUpdate != update {
		t.Fatalf("persistedUpdate = %#v, want %#v", persistedUpdate, update)
	}
	if appConfig.API.Token != update.AccessToken {
		t.Fatalf("appConfig.API.Token = %q, want %q", appConfig.API.Token, update.AccessToken)
	}
}
