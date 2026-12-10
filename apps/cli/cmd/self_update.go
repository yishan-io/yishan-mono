package cmd

import (
	"fmt"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/platform/version"
	"yishan/apps/cli/internal/selfupdate"
)

func newSelfUpdateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "self-update [version]",
		Short: "Update the CLI to the latest (or specified) version",
		Long: `Download and replace the current CLI binary with a newer version from GitHub Releases.

If no version is given, the latest release is used. The binary is verified
against the published SHA-256 checksum before installation.`,
		Example: `  yishan self-update
  yishan self-update 0.12.0
  yishan self-update --force`,
		Args: cobra.MaximumNArgs(1),
		RunE: runSelfUpdate,
	}
	command.Flags().BoolP("force", "f", false, "re-install even if already up to date")
	return command
}

func runSelfUpdate(cmd *cobra.Command, args []string) error {
	ctx := cmd.Context()
	force, err := cmd.Flags().GetBool("force")
	if err != nil {
		return err
	}

	var rel *selfupdate.Release
	if len(args) == 1 {
		rel = selfupdate.ReleaseForVersion(args[0])
		fmt.Printf("Target version: %s\n", rel.Version)
	} else {
		fmt.Println("Checking for updates...")
		rel, err = selfupdate.LatestRelease(ctx)
		if err != nil {
			return fmt.Errorf("failed to check for updates: %w", err)
		}
		fmt.Printf("Latest version: %s\n", rel.Version)
	}

	fmt.Printf("Current version: %s\n", version.Version)

	if !force && !rel.IsNewer() {
		fmt.Println("Already up to date.")
		return nil
	}

	if err := rel.Apply(ctx, func(msg string) {
		fmt.Println(msg)
	}); err != nil {
		return err
	}

	fmt.Printf("\nUpdated to %s\n", rel.Version)
	return nil
}
