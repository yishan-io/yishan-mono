package auth

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/platform/config"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"

	"github.com/spf13/cobra"
)

func newLogoutCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "logout",
		Short: "Logout and clear local auth credentials",
		Long: `Revoke the active refresh token on the server and remove local credentials.

If token revocation fails (e.g. due to a network error) local credentials are
cleared anyway. Environment-variable credentials (YISHAN_API_TOKEN,
YISHAN_API_REFRESH_TOKEN) are not affected — unset them manually to fully
sign out of the current shell.`,
		Example: `  yishan logout`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			err := executeLogout(&deps.Config, func(refreshToken string) error {
				_, err := deps.APIClient.RevokeToken(refreshToken)
				return err
			}, cmd.ErrOrStderr())
			if err == nil {
				signOutDaemon(cmd.Context(), cmd.ErrOrStderr())
			}
			return err
		},
	}
	return command
}

func executeLogout(
	cfg *config.Config,
	revokeToken func(refreshToken string) error,
	stderrWriter interface{ Write([]byte) (int, error) },
) error {
	refreshToken := cfg.API.RefreshToken
	if refreshToken != "" {
		if err := revokeToken(refreshToken); err != nil {
			_, _ = fmt.Fprintf(
				stderrWriter,
				"Warning: failed to revoke refresh token on server; clearing local credentials anyway: %v\n",
				err,
			)
		}
	}

	storedCredentials, err := account.HasStoredCredentials(cfg.ConfigPath)
	if err != nil {
		return err
	}

	printEnvCredentialNotice(stderrWriter)

	if !storedCredentials {
		return output.PrintAny(map[string]string{"status": "ok", "message": "already logged out"})
	}

	if err := account.ClearStoredCredentials(cfg); err != nil {
		return err
	}

	return output.PrintAny(map[string]string{"status": "ok", "message": "logout successful"})
}

// signOutDaemon tells a running daemon that the user signed out, so it drops
// the credentials it holds and closes the relay connection.
func signOutDaemon(ctx context.Context, stderrWriter io.Writer) {
	if err := account.LocalDaemonLink().SignOut(ctx); err != nil {
		_, _ = fmt.Fprintf(stderrWriter, "Warning: the running daemon is still signed in; restart it: %v\n", err)
	}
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
