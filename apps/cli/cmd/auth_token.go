package cmd

import (
	"fmt"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account"
)

// localAccessToken refreshes the local credentials when no daemon runs.
func localAccessToken() (account.AccessTokenResult, error) {
	token, expiresAt, err := account.New(&deps.Config).EnsureFreshAccessToken()
	return account.AccessTokenResult{AccessToken: token, AccessTokenExpiresAt: expiresAt}, err
}

var authTokenCmd = &cobra.Command{
	Use:   "token",
	Short: "Print the current access token, refreshed when needed (for local relay testing)",
	RunE: func(cmd *cobra.Command, _ []string) error {
		var daemon account.DaemonCaller
		client, locateErr := cmdutil.ResolveDaemonClient()
		if locateErr == nil {
			daemon = client
		}
		result, err := account.CurrentAccessToken(cmd.Context(), daemon, locateErr, localAccessToken)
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

func init() {
	authCmd.AddCommand(authTokenCmd)
}
