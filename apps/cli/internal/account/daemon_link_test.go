package account

import (
	"context"
	"errors"
	"github.com/spf13/viper"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

type fakeDaemonCaller struct {
	call func(ctx context.Context, method string, params any, out any) error
}

func (f fakeDaemonCaller) Call(ctx context.Context, method string, params any, out any) error {
	return f.call(ctx, method, params, out)
}

const testDaemonURL = "ws://127.0.0.1:65072/ws"

func runningDaemon(t *testing.T, call func(ctx context.Context, method string, params any, out any) error) DaemonLink {
	t.Helper()
	return DaemonLink{
		Find: func() (string, error) { return testDaemonURL, nil },
		Dial: func(wsURL string) DaemonCaller {
			if wsURL != testDaemonURL {
				t.Fatalf("wsURL = %q, want %q", wsURL, testDaemonURL)
			}
			return fakeDaemonCaller{call: call}
		},
	}
}

func stoppedDaemon(t *testing.T) DaemonLink {
	t.Helper()
	return DaemonLink{
		Find: func() (string, error) { return "", daemonctl.ErrNotRunning },
		Dial: func(string) DaemonCaller {
			t.Fatal("Dial should not be called without a daemon")
			return nil
		},
	}
}

func replyOK(_ context.Context, _ string, _ any, out any) error {
	*out.(*map[string]bool) = map[string]bool{"ok": true}
	return nil
}

func TestSyncTokensCallsPersistMethodWhenDaemonIsRunning(t *testing.T) {
	update := cloudapi.TokenUpdate{
		AccessToken: "fresh-access", RefreshToken: "fresh-refresh",
		AccessTokenExpiresAt: "2026-06-29T00:00:00Z", RefreshTokenExpiresAt: "2026-06-30T00:00:00Z",
	}
	link := runningDaemon(t, func(ctx context.Context, method string, params any, out any) error {
		if method != rpc.MethodAppPersistAuthTokens {
			t.Fatalf("method = %q, want %q", method, rpc.MethodAppPersistAuthTokens)
		}
		if got, ok := params.(cloudapi.TokenUpdate); !ok || got != update {
			t.Fatalf("params = %#v, want %#v", params, update)
		}
		return replyOK(ctx, method, params, out)
	})
	handled, err := link.SyncTokens(context.Background(), update)
	if err != nil || !handled {
		t.Fatalf("SyncTokens = %v, %v; want handled", handled, err)
	}
}

func TestSyncTokensSkipsWithoutDaemon(t *testing.T) {
	handled, err := stoppedDaemon(t).SyncTokens(context.Background(), cloudapi.TokenUpdate{AccessToken: "a"})
	if err != nil || handled {
		t.Fatalf("SyncTokens = %v, %v; want not handled", handled, err)
	}
}

func TestSyncTokensReportsDaemonFailures(t *testing.T) {
	for _, tc := range []struct {
		name string
		call func(context.Context, string, any, any) error
		want string
	}{
		{"call error", func(context.Context, string, any, any) error { return errors.New("boom") },
			"sync daemon auth tokens: boom"},
		{"rejected", func(_ context.Context, _ string, _ any, out any) error {
			*out.(*map[string]bool) = map[string]bool{"ok": false}
			return nil
		}, "sync daemon auth tokens: daemon rejected auth token update"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			handled, err := runningDaemon(t, tc.call).SyncTokens(context.Background(), cloudapi.TokenUpdate{})
			if !handled || err == nil || err.Error() != tc.want {
				t.Fatalf("SyncTokens = %v, %v; want handled, %q", handled, err, tc.want)
			}
		})
	}
}

func TestSignOut(t *testing.T) {
	if err := stoppedDaemon(t).SignOut(context.Background()); err != nil {
		t.Fatalf("no daemon: %v", err)
	}
	var method string
	link := runningDaemon(t, func(_ context.Context, m string, _ any, _ any) error {
		method = m
		return errors.New("down")
	})
	if err := link.SignOut(context.Background()); err == nil || method != rpc.MethodAppLogout {
		t.Fatalf("SignOut = %v, method %q", err, method)
	}
}

func TestLoginTokensPersistUsesDaemonWithoutLocalWrite(t *testing.T) {
	cfg := &config.Config{ConfigPath: filepath.Join(t.TempDir(), "credential.yaml")}
	tokens := LoginTokens{
		Link:   runningDaemon(t, replyOK),
		Config: cfg,
		PersistLocal: func(cloudapi.TokenUpdate) error {
			t.Fatal("PersistLocal should not be called")
			return nil
		},
	}
	update := cloudapi.TokenUpdate{AccessToken: "fresh-access", RefreshToken: "fresh-refresh"}
	warning, err := tokens.Persist(context.Background(), update)
	if err != nil || warning != nil {
		t.Fatalf("Persist = %v, %v", warning, err)
	}
	if cfg.API.Token != update.AccessToken || cfg.API.RefreshToken != update.RefreshToken {
		t.Fatalf("config API = %#v, want tokens applied", cfg.API)
	}
}

func TestLoginTokensPersistFallsBackToLocalOnDaemonError(t *testing.T) {
	var persisted cloudapi.TokenUpdate
	tokens := LoginTokens{
		Link:         runningDaemon(t, func(context.Context, string, any, any) error { return errors.New("boom") }),
		Config:       &config.Config{},
		PersistLocal: func(update cloudapi.TokenUpdate) error { persisted = update; return nil },
	}
	update := cloudapi.TokenUpdate{AccessToken: "fresh-access"}
	warning, err := tokens.Persist(context.Background(), update)
	if err != nil || warning == nil || warning.Error() != "sync daemon auth tokens: boom" {
		t.Fatalf("Persist = %v, %v", warning, err)
	}
	if persisted != update {
		t.Fatalf("persisted = %#v, want %#v", persisted, update)
	}
}

func TestLoginTokensPersistReturnsLocalError(t *testing.T) {
	localErr := errors.New("disk full")
	tokens := LoginTokens{
		Link:         stoppedDaemon(t),
		Config:       &config.Config{},
		PersistLocal: func(cloudapi.TokenUpdate) error { return localErr },
	}
	if _, err := tokens.Persist(context.Background(), cloudapi.TokenUpdate{}); !errors.Is(err, localErr) {
		t.Fatalf("err = %v", err)
	}
}

type fakeAccessTokenDaemon struct{ method string }

func (f *fakeAccessTokenDaemon) Call(_ context.Context, method string, _ any, out any) error {
	f.method = method
	*out.(*AccessTokenResult) = AccessTokenResult{AccessToken: "from-daemon"}
	return nil
}

func TestCurrentAccessToken(t *testing.T) {
	daemon := &fakeAccessTokenDaemon{}
	for _, tc := range []struct {
		name      string
		daemonErr error
		localErr  error
		want      string
		wantErr   bool
	}{
		{name: "running daemon", want: "from-daemon"},
		{name: "no daemon", daemonErr: daemonctl.ErrNotRunning, want: "local"},
		{name: "no daemon, signed out", daemonErr: daemonctl.ErrNotRunning, localErr: errors.New("x"), wantErr: true},
		{name: "daemon state unreadable", daemonErr: errors.New("bad state"), wantErr: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			local := func() (AccessTokenResult, error) {
				return AccessTokenResult{AccessToken: "local"}, tc.localErr
			}
			got, err := CurrentAccessToken(context.Background(), daemon, tc.daemonErr, local)
			if (err != nil) != tc.wantErr || got.AccessToken != tc.want {
				t.Fatalf("token = %q, err = %v; want %q, error %v", got.AccessToken, err, tc.want, tc.wantErr)
			}
			if tc.want == "from-daemon" && daemon.method != rpc.MethodAppGetAccessToken {
				t.Fatalf("daemon method = %q", daemon.method)
			}
		})
	}
}

func TestStoredCredentials(t *testing.T) {
	path := filepath.Join(t.TempDir(), "credential.yaml")
	if has, err := HasStoredCredentials(path); err != nil || has {
		t.Fatalf("missing file: %v, %v", has, err)
	}
	cfg := &config.Config{ConfigPath: path}
	cfg.API.Token = "access"
	if err := config.UpdateFile(path, func(file *viper.Viper) { file.Set(config.KeyAPIToken, "access") }); err != nil {
		t.Fatal(err)
	}
	if has, err := HasStoredCredentials(path); err != nil || !has {
		t.Fatalf("seeded file: %v, %v", has, err)
	}
	if err := ClearStoredCredentials(cfg); err != nil {
		t.Fatal(err)
	}
	if has, err := HasStoredCredentials(path); err != nil || has || cfg.API.Token != "" {
		t.Fatalf("after clear: %v, %v, token %q", has, err, cfg.API.Token)
	}
}
