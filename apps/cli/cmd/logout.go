package cmd

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/spf13/cobra"
	"github.com/spf13/viper"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

var logoutCmd = &cobra.Command{
	Use:   "logout",
	Short: "Logout and clear local auth credentials",
	Long: `Revoke the active refresh token on the server and remove local credentials.

If token revocation fails (e.g. due to a network error) local credentials are
cleared anyway. Environment-variable credentials (YISHAN_API_TOKEN,
YISHAN_API_REFRESH_TOKEN) are not affected — unset them manually to fully
sign out of the current shell.`,
	Example: `  yishan logout`,
	RunE: func(cmd *cobra.Command, _ []string) error {
		err := executeLogout(func(refreshToken string) error {
			_, err := apiClient.RevokeToken(refreshToken)
			return err
		}, cmd.ErrOrStderr())
		if err == nil {
			signOutDaemon(cmd.Context(), cmd.ErrOrStderr())
		}
		return err
	},
}

func init() {
	rootCmd.AddCommand(logoutCmd)
}

func executeLogout(
	revokeToken func(refreshToken string) error,
	stderrWriter interface{ Write([]byte) (int, error) },
) error {
	refreshToken := appConfig.API.RefreshToken
	if refreshToken != "" {
		if err := revokeToken(refreshToken); err != nil {
			_, _ = fmt.Fprintf(
				stderrWriter,
				"Warning: failed to revoke refresh token on server; clearing local credentials anyway: %v\n",
				err,
			)
		}
	}

	storedCredentials, err := hasStoredLocalCredentials(appConfig.ConfigPath)
	if err != nil {
		return err
	}

	printEnvCredentialNotice(stderrWriter)

	if !storedCredentials {
		return output.PrintAny(map[string]string{"status": "ok", "message": "already logged out"})
	}

	if err := clearLocalCredentials(); err != nil {
		return err
	}

	return output.PrintAny(map[string]string{"status": "ok", "message": "logout successful"})
}

// signOutDaemon tells a running daemon that the user signed out, so it drops
// the credentials it holds and closes the relay connection.
func signOutDaemon(ctx context.Context, stderrWriter io.Writer) {
	wsURL, err := findDaemonForAuthSync()
	if errors.Is(err, daemonctl.ErrNotRunning) {
		return
	}
	if err == nil {
		requestContext, cancel := context.WithTimeout(ctx, daemonAuthSyncRequestTimeout)
		defer cancel()
		err = newDaemonRPCClientForAuthSync(wsURL).Call(requestContext, rpc.MethodAppLogout, nil, nil)
	}
	if err != nil {
		_, _ = fmt.Fprintf(stderrWriter, "Warning: the running daemon is still signed in; restart it: %v\n", err)
	}
}

func hasStoredLocalCredentials(configPath string) (bool, error) {
	v := viper.New()
	v.SetConfigFile(configPath)
	if err := v.ReadInConfig(); err != nil {
		if os.IsNotExist(err) {
			return false, nil
		}
		if _, ok := err.(viper.ConfigFileNotFoundError); ok {
			return false, nil
		}
		return false, err
	}

	return v.GetString(config.KeyAPIToken) != "" ||
		v.GetString(config.KeyAPIRefreshToken) != "" ||
		v.GetString(config.KeyAPIAccessTokenExpiresAt) != "" ||
		v.GetString(config.KeyAPIRefreshTokenExpiresAt) != "", nil
}

func clearLocalCredentials() error {
	if err := config.UpdateFile(appConfig.ConfigPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyAPIToken, "")
		cfg.Set(config.KeyAPIRefreshToken, "")
		cfg.Set(config.KeyAPIAccessTokenExpiresAt, "")
		cfg.Set(config.KeyAPIRefreshTokenExpiresAt, "")
	}); err != nil {
		return err
	}

	appConfig.API.Token = ""
	appConfig.API.RefreshToken = ""
	appConfig.API.AccessTokenExpiresAt = ""
	appConfig.API.RefreshTokenExpiresAt = ""

	return nil
}

func printEnvCredentialNotice(stderrWriter interface{ Write([]byte) (int, error) }) {
	if strings.TrimSpace(os.Getenv("YISHAN_API_TOKEN")) == "" &&
		strings.TrimSpace(os.Getenv("YISHAN_API_REFRESH_TOKEN")) == "" {
		return
	}
	_, _ = fmt.Fprintf(
		stderrWriter,
		"Note: environment-based API credentials are still set. Unset YISHAN_API_TOKEN/YISHAN_API_REFRESH_TOKEN to "+
			"fully sign out this shell.\n",
	)
}
