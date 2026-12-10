package auth

import (
	"context"
	"fmt"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/platform/config"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account/login"
	"yishan/apps/cli/internal/cloudapi"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"
)

func newLoginCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "login",
		Short: "Login via OAuth in browser",
		Long: `Authenticate with Yishan via an OAuth browser flow.

Opens your default browser to complete authentication with the selected
provider. On success the access and refresh tokens are persisted to the
local credential file and the local daemon node is registered with the API.`,
		Example: `  yishan login
  yishan login --provider github`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			provider, err := cmd.Flags().GetString("provider")
			if err != nil {
				return err
			}
			if provider != "google" && provider != "github" {
				return fmt.Errorf("unsupported provider %q (allowed: google, github)", provider)
			}

			result, err := login.RunBrowserFlow(context.Background(), login.FlowConfig{
				BaseURL:  deps.Config.API.BaseURL,
				Provider: provider,
			})
			if err != nil {
				return err
			}

			if err := persistLoginTokens(cmd, &deps.Config, result); err != nil {
				return err
			}

			return output.PrintAny(map[string]string{"status": "ok", "message": "login successful"})
		},
	}
	command.Flags().String("provider", "google", "oauth provider (google|github)")
	return command
}

// persistLoginTokens stores the tokens of a new login and warns when the
// running daemon could not take them.
func persistLoginTokens(cmd *cobra.Command, cfg *config.Config, result login.FlowResult) error {
	warning, err := account.LoginTokens{
		Link:         account.LocalDaemonLink(),
		Config:       cfg,
		PersistLocal: account.New(cfg).PersistAuthTokens,
	}.Persist(cmd.Context(), cloudapi.TokenUpdate{
		AccessToken:           result.AccessToken,
		RefreshToken:          result.RefreshToken,
		AccessTokenExpiresAt:  result.AccessTokenExpiresAt,
		RefreshTokenExpiresAt: result.RefreshTokenExpiresAt,
	})
	if err != nil {
		return err
	}
	if warning != nil {
		log.Warn().Err(warning).Msg("failed to sync auth tokens to running daemon after login")
		_, _ = fmt.Fprintf(
			cmd.ErrOrStderr(),
			"Warning: running daemon auth session was not refreshed; restart the daemon or login again if daemon "+
				"requests re-authentication: %v\n",
			warning,
		)
	}
	return nil
}
