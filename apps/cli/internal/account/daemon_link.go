package account

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/spf13/viper"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

// daemonRequestTimeout bounds one credential call to the running daemon.
const daemonRequestTimeout = 5 * time.Second

// DaemonCaller makes one daemon RPC call; *daemonclient.Client is one.
type DaemonCaller interface {
	Call(ctx context.Context, method string, params any, out any) error
}

// DaemonLink reaches the running daemon, which owns the credentials while it
// runs. Tests replace Find and Dial.
type DaemonLink struct {
	Find func() (string, error)
	Dial func(wsURL string) DaemonCaller
}

// LocalDaemonLink is the DaemonLink of this machine's daemon.
func LocalDaemonLink() DaemonLink {
	return DaemonLink{
		Find: daemonctl.Find,
		Dial: func(wsURL string) DaemonCaller { return daemonclient.New(wsURL) },
	}
}

// call makes one call to the running daemon. It reports false, with no
// error, when no daemon runs.
func (l DaemonLink) call(ctx context.Context, method string, params any, out any) (bool, error) {
	wsURL, err := l.Find()
	if errors.Is(err, daemonctl.ErrNotRunning) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	requestContext, cancel := context.WithTimeout(ctx, daemonRequestTimeout)
	defer cancel()
	return true, l.Dial(wsURL).Call(requestContext, method, params, out)
}

// SyncTokens hands new tokens to the running daemon, which stores them. It
// reports false when no daemon runs.
func (l DaemonLink) SyncTokens(ctx context.Context, update cloudapi.TokenUpdate) (bool, error) {
	var result map[string]bool
	handled, err := l.call(ctx, rpc.MethodAppPersistAuthTokens, update, &result)
	if !handled && err != nil {
		return false, err
	}
	if err != nil {
		return true, fmt.Errorf("sync daemon auth tokens: %w", err)
	}
	if ok, exists := result["ok"]; handled && exists && !ok {
		return true, errors.New("sync daemon auth tokens: daemon rejected auth token update")
	}
	return handled, nil
}

// SignOut tells a running daemon that the user signed out, so it drops the
// credentials it holds and closes the relay connection. No daemon is not an
// error.
func (l DaemonLink) SignOut(ctx context.Context) error {
	_, err := l.call(ctx, rpc.MethodAppLogout, nil, nil)
	return err
}

// LoginTokens stores the tokens of a new login.
type LoginTokens struct {
	Link   DaemonLink
	Config *config.Config
	// PersistLocal writes the tokens to the credential file and Config.
	PersistLocal func(cloudapi.TokenUpdate) error
}

// Persist hands the tokens to the running daemon, which writes them, and
// updates Config. Without a daemon, or when the daemon fails, it writes
// them itself; a daemon failure then comes back as the warning.
func (t LoginTokens) Persist(ctx context.Context, update cloudapi.TokenUpdate) (warning error, err error) {
	daemonHandled, syncErr := t.Link.SyncTokens(ctx, update)
	if daemonHandled && syncErr == nil {
		ApplyTokenUpdate(t.Config, update)
		return nil, nil
	}
	if err := t.PersistLocal(update); err != nil {
		return nil, err
	}
	return syncErr, nil
}

// ApplyTokenUpdate sets the tokens in cfg without writing the file.
func ApplyTokenUpdate(cfg *config.Config, update cloudapi.TokenUpdate) {
	cfg.API.Token = update.AccessToken
	cfg.API.RefreshToken = update.RefreshToken
	cfg.API.AccessTokenExpiresAt = update.AccessTokenExpiresAt
	cfg.API.RefreshTokenExpiresAt = update.RefreshTokenExpiresAt
}

// CurrentAccessToken asks the running daemon, which owns the credentials and
// refreshes them, so the CLI never rotates the refresh token behind its back.
// locateErr is the error of finding that daemon; without a daemon it falls
// back to local.
func CurrentAccessToken(
	ctx context.Context,
	daemon DaemonCaller,
	locateErr error,
	local func() (AccessTokenResult, error),
) (AccessTokenResult, error) {
	if errors.Is(locateErr, daemonctl.ErrNotRunning) {
		result, err := local()
		if err != nil {
			return AccessTokenResult{}, fmt.Errorf("get access token: %w", err)
		}
		return result, nil
	}
	if locateErr != nil {
		return AccessTokenResult{}, fmt.Errorf("find daemon: %w", locateErr)
	}
	var result AccessTokenResult
	if err := daemon.Call(ctx, rpc.MethodAppGetAccessToken, nil, &result); err != nil {
		return AccessTokenResult{}, fmt.Errorf("get access token from daemon: %w", err)
	}
	return result, nil
}

// HasStoredCredentials reports whether the credential file at configPath
// holds any token.
func HasStoredCredentials(configPath string) (bool, error) {
	v := viper.New()
	v.SetConfigFile(configPath)
	if err := v.ReadInConfig(); err != nil {
		var notFound viper.ConfigFileNotFoundError
		if os.IsNotExist(err) || errors.As(err, &notFound) {
			return false, nil
		}
		return false, err
	}
	return v.GetString(config.KeyAPIToken) != "" ||
		v.GetString(config.KeyAPIRefreshToken) != "" ||
		v.GetString(config.KeyAPIAccessTokenExpiresAt) != "" ||
		v.GetString(config.KeyAPIRefreshTokenExpiresAt) != "", nil
}

// ClearStoredCredentials empties the tokens in the credential file and in
// cfg.
func ClearStoredCredentials(cfg *config.Config) error {
	if err := config.UpdateFile(cfg.ConfigPath, func(file *viper.Viper) {
		file.Set(config.KeyAPIToken, "")
		file.Set(config.KeyAPIRefreshToken, "")
		file.Set(config.KeyAPIAccessTokenExpiresAt, "")
		file.Set(config.KeyAPIRefreshTokenExpiresAt, "")
	}); err != nil {
		return err
	}
	ApplyTokenUpdate(cfg, cloudapi.TokenUpdate{})
	return nil
}
