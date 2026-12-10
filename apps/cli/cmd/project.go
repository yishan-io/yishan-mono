package cmd

import (
	"context"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"

	"github.com/spf13/cobra"
)

func newProjectCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "project",
		Short: "Project operations",
		Long:  `List projects for the current organization on this machine.`,
	}
	command.AddCommand(newProjectListCommand())
	return command
}

func newProjectListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "list",
		Short: "List projects",
		Long:  `List all projects (read from the local daemon).`,
		Example: `  yishan project list
  yishan project list --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			client, err := cmdutil.ResolveDaemonClient()
			if err == nil {
				var projects any
				if callErr := client.Call(context.Background(), "project.list", nil, &projects); callErr == nil {
					return output.PrintAny(projects)
				}
			}

			return output.PrintAny([]string{})
		},
	}
	command.Flags().BoolP("verbose", "v", false, "show full response fields")
	return command
}
