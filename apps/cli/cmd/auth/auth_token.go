package auth

import (
	"fmt"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/platform/config"
)

// localAccessToken refreshes the local credentials when no daemon runs.
func localAccessToken(cfg *config.Config) (account.AccessTokenResult, error) {
	token, expiresAt, err := account.New(cfg).EnsureFreshAccessToken()
	return account.AccessTokenResult{AccessToken: token, AccessTokenExpiresAt: expiresAt}, err
}

func newTokenCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "token",
		Short: "Print the current access token, refreshed when needed (for local relay testing)",
		RunE: func(cmd *cobra.Command, _ []string) error {
			var daemon account.DaemonCaller
			client, locateErr := cmdutil.ResolveDaemonClient()
			if locateErr == nil {
				daemon = client
			}
			local := func() (account.AccessTokenResult, error) { return localAccessToken(&deps.Config) }
			result, err := account.CurrentAccessToken(cmd.Context(), daemon, locateErr, local)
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
	return command
}
