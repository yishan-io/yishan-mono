package cmd

import (
	"fmt"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/platform/version"

	"github.com/spf13/cobra"
)

func newVersionCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "version",
		Short: "Print CLI version",
		Long:  `Print the current CLI version string.`,
		Example: `  yishan version
  yishan version --output json`,
		RunE: func(_ *cobra.Command, _ []string) error {
			if !output.IsJSON() {
				fmt.Println(version.Version)
				return nil
			}

			return output.PrintAny(map[string]string{"version": version.Version})
		},
	}
	return command
}
