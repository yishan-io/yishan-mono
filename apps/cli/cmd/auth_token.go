package cmd

import (
	"context"
	"errors"
	"fmt"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/rpc"
)

// accessTokenRPCClient is the daemon call authTokenCmd needs.
type accessTokenRPCClient interface {
	Call(ctx context.Context, method string, params any, out any) error
}

// localAccessToken refreshes the local credentials when no daemon runs.
func localAccessToken() (account.AccessTokenResult, error) {
	token, expiresAt, err := account.New(&appConfig).EnsureFreshAccessToken()
	return account.AccessTokenResult{AccessToken: token, AccessTokenExpiresAt: expiresAt}, err
}

var authTokenCmd = &cobra.Command{
	Use:   "token",
	Short: "Print the current access token, refreshed when needed (for local relay testing)",
	RunE: func(cmd *cobra.Command, _ []string) error {
		var daemon accessTokenRPCClient
		client, locateErr := daemonctl.LocateClient()
		if locateErr == nil {
			daemon = client
		}
		result, err := currentAccessToken(cmd.Context(), daemon, locateErr, localAccessToken)
		if err != nil {
			return err
		}
		if output.IsJSON() {
			return output.PrintAny(result)
		}
		_, err = fmt.Fprintln(cmd.OutOrStdout(), result.AccessToken)
		return err
	},
}

// currentAccessToken asks the running daemon, which owns the credentials and
// refreshes them, so the CLI never rotates the refresh token behind its back.
// locateErr is the error of finding that daemon; without a daemon it falls
// back to local.
func currentAccessToken(
	ctx context.Context,
	daemon accessTokenRPCClient,
	locateErr error,
	local func() (account.AccessTokenResult, error),
) (account.AccessTokenResult, error) {
	if errors.Is(locateErr, daemonctl.ErrNotRunning) {
		result, err := local()
		if err != nil {
			return account.AccessTokenResult{}, fmt.Errorf("get access token: %w", err)
		}
		return result, nil
	}
	if locateErr != nil {
		return account.AccessTokenResult{}, fmt.Errorf("find daemon: %w", locateErr)
	}
	var result account.AccessTokenResult
	if err := daemon.Call(ctx, rpc.MethodAppGetAccessToken, nil, &result); err != nil {
		return account.AccessTokenResult{}, fmt.Errorf("get access token from daemon: %w", err)
	}
	return result, nil
}

func init() {
	authCmd.AddCommand(authTokenCmd)
}
