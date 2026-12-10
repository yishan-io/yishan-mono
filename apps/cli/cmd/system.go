package cmd

import (
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"

	"github.com/spf13/cobra"
)

func newHealthCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "health",
		Short: "Check API health",
		Long:  `Check the health of the Yishan API service. Exits with a non-zero code if the API is unreachable.`,
		Example: `  yishan health
  yishan health --output json`,
		RunE: func(_ *cobra.Command, _ []string) error {
			response, err := deps.APIClient.Health()
			if err != nil {
				return err
			}

			return output.PrintAny(response)
		},
	}
	return command
}

func newWhoamiCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:     "whoami",
		Aliases: []string{"me"},
		Short:   "Show current authenticated user",
		Long:    `Show the identity of the currently authenticated user based on the active API token.`,
		Example: `  yishan whoami
  yishan whoami --output json`,
		RunE: func(_ *cobra.Command, _ []string) error {
			response, err := deps.APIClient.WhoAmI()
			if err != nil {
				return err
			}

			return output.PrintAny(response)
		},
	}
	return command
}
