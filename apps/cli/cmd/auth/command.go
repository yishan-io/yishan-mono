// Package auth holds the sign-in commands: auth, login and logout.
package auth

import (
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"

	"github.com/spf13/cobra"
)

func newRefreshCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "refresh",
		Short: "Refresh access token",
		RunE: func(cmd *cobra.Command, _ []string) error {
			refreshToken, err := cmd.Flags().GetString("refresh-token")
			if err != nil {
				return err
			}

			response, err := deps.APIClient.RefreshToken(refreshToken)
			if err != nil {
				return err
			}

			return output.PrintAny(response)
		},
	}
	addRefreshTokenFlag(command)
	return command
}

func newRevokeCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "revoke",
		Short: "Revoke refresh token",
		RunE: func(cmd *cobra.Command, _ []string) error {
			refreshToken, err := cmd.Flags().GetString("refresh-token")
			if err != nil {
				return err
			}

			response, err := deps.APIClient.RevokeToken(refreshToken)
			if err != nil {
				return err
			}

			return output.PrintAny(response)
		},
	}
	addRefreshTokenFlag(command)
	return command
}

// NewCommands builds `yishan auth`, `yishan login` and `yishan logout`.
func NewCommands(deps *cmdutil.Deps) []*cobra.Command {
	command := &cobra.Command{
		Use:   "auth",
		Short: "Authentication operations",
	}
	command.AddCommand(newRefreshCommand(deps), newRevokeCommand(deps), newTokenCommand(deps))
	return []*cobra.Command{command, newLoginCommand(deps), newLogoutCommand(deps)}
}

// addRefreshTokenFlag adds the required --refresh-token.
func addRefreshTokenFlag(command *cobra.Command) {
	command.Flags().String("refresh-token", "", "refresh token")
	cobra.CheckErr(command.MarkFlagRequired("refresh-token"))
}
