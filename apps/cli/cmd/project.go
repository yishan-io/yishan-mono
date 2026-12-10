package cmd

import (
	"context"
	"yishan/apps/cli/internal/daemonctl"

	"github.com/spf13/cobra"
	"yishan/apps/cli/cmd/output"
)

var projectCmd = &cobra.Command{
	Use:   "project",
	Short: "Project operations",
	Long:  `List projects for the current organization on this machine.`,
}

var projectListCmd = &cobra.Command{
	Use:   "list",
	Short: "List projects",
	Long:  `List all projects (read from the local daemon).`,
	Example: `  yishan project list
  yishan project list --output json`,
	RunE: func(cmd *cobra.Command, _ []string) error {
		client, err := daemonctl.LocateClient()
		if err == nil {
			var projects any
			if callErr := client.Call(context.Background(), "project.list", nil, &projects); callErr == nil {
				return output.PrintAny(projects)
			}
		}

		return output.PrintAny([]string{})
	},
}

func init() {
	rootCmd.AddCommand(projectCmd)
	projectCmd.AddCommand(projectListCmd)

	projectListCmd.Flags().BoolP("verbose", "v", false, "show full response fields")
}
