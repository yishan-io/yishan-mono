package cmd

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade"
)

var (
	upgradeDryRun bool
	upgradeRetry  bool
)

var upgradeCmd = &cobra.Command{
	Use:   "upgrade",
	Short: "Upgrade the Yishan home to the layout of this version",
	Long: `Back up the data of an older Yishan version and convert it to the layout
this version reads. The daemon commands start, run and restart do this on
their own; this command runs it by hand. The backup goes to backups/ in the
Yishan home, and "yishan upgrade restore" puts it back.`,
	Example: `  yishan upgrade --dry-run
  yishan upgrade
  yishan upgrade --retry`,
	Args: cobra.NoArgs,
	RunE: runUpgrade,
}

var upgradeRestoreCmd = &cobra.Command{
	Use:   "restore <backup>",
	Short: "Put the home back as it was before an upgrade",
	Long: `Stop the daemon, set aside what the upgrade created and copy the backed-up
files back. <backup> is a directory name under backups/ in the Yishan home.
Install the older Yishan version afterwards.`,
	Example: `  yishan upgrade restore 0.27-20261205-153000`,
	Args:    cobra.ExactArgs(1),
	RunE:    restoreUpgrade,
}

// upgradeHome upgrades the Yishan home before a daemon command runs.
func upgradeHome(cmd *cobra.Command, _ []string) error {
	ctx := cmd.Context()
	if ctx == nil {
		ctx = context.Background()
	}
	return upgradeYishanHome(ctx)
}

// upgradeYishanHome upgrades the Yishan home before the daemon starts, and
// rereads the credential file when it moved.
func upgradeYishanHome(ctx context.Context) error {
	home, err := config.HomeDir()
	if err != nil {
		return err
	}
	report, err := upgrade.Run(ctx, home, upgrade.Options{})
	if err != nil {
		return err
	}
	if report.Status != upgrade.StatusUpgraded {
		return nil
	}
	return readAppConfig()
}

func runUpgrade(cmd *cobra.Command, _ []string) error {
	home, err := config.HomeDir()
	if err != nil {
		return err
	}
	if upgradeDryRun {
		plan, err := upgrade.Check(home)
		if err != nil {
			return err
		}
		return printUpgradePlan(plan)
	}
	ctx := cmd.Context()
	if ctx == nil {
		ctx = context.Background()
	}
	report, err := upgrade.Run(ctx, home, upgrade.Options{Retry: upgradeRetry})
	if err != nil {
		return err
	}
	if report.Status == upgrade.StatusUpgraded {
		if err := readAppConfig(); err != nil {
			return err
		}
	}
	return printUpgradeReport(report)
}

func restoreUpgrade(_ *cobra.Command, args []string) error {
	home, err := config.HomeDir()
	if err != nil {
		return err
	}
	setAside, err := upgrade.Restore(home, args[0], time.Now())
	if err != nil {
		names, _ := upgrade.ListBackups(home) // only a hint
		if len(names) > 0 {
			return fmt.Errorf("%w (backups: %s)", err, strings.Join(names, ", "))
		}
		return err
	}
	if output.IsJSON() {
		return output.PrintAny(map[string]string{"restored": args[0], "setAside": setAside})
	}
	fmt.Printf("Restored %s. What the upgrade created is in %s.\n", args[0], setAside)
	fmt.Println("Install the Yishan version the backup came from before you start the daemon.")
	return nil
}

func printUpgradePlan(plan upgrade.Plan) error {
	if output.IsJSON() {
		return output.PrintAny(plan)
	}
	switch {
	case plan.UpToDate:
		fmt.Printf("%s has the current layout: nothing to upgrade.\n", plan.Home)
		return nil
	case plan.Fresh(), plan.FromLayout > 0 && len(plan.ProjectEntries) == 0 && plan.MemoryProblem == "":
		fmt.Printf("%s has no data of an older version: the upgrade only marks it.\n", plan.Home)
		return nil
	}
	fmt.Printf("The upgrade of %s backs up and then moves:\n", plan.Home)
	for _, move := range plan.Moves {
		fmt.Printf("  %s -> %s\n", move.From[0], move.To[0])
	}
	if plan.LegacyMemoryDir != "" {
		fmt.Printf("It converts the 0.27 user memory in %s.\n", plan.LegacyMemoryDir)
	}
	if len(plan.Moves) > 0 {
		fmt.Println("After the move it converts the 0.27 MEMORY.md files of the projects' context directories.")
	}
	for _, file := range plan.MemoryFiles {
		fmt.Printf("It converts %s.\n", file.Path)
	}
	for _, dir := range plan.ProjectEntries {
		fmt.Printf("It moves the memory entries of project %s out of %s.\n", dir.ProjectID, dir.Dir)
	}
	if plan.MemoryProblem != "" {
		fmt.Printf("It cannot list the project memory files yet: %s\n", plan.MemoryProblem)
	}
	return nil
}

func printUpgradeReport(report upgrade.Report) error {
	if output.IsJSON() {
		return output.PrintAny(report)
	}
	switch report.Status {
	case upgrade.StatusUpToDate:
		fmt.Printf("%s has the current layout: nothing to upgrade.\n", report.Home)
		if len(report.Failed) > 0 {
			fmt.Printf("%d files were not converted; yishan upgrade --retry tries them again:\n", len(report.Failed))
			for _, line := range report.Failed {
				fmt.Printf("  %s\n", line)
			}
		}
	case upgrade.StatusFresh:
		fmt.Printf("%s had no data of an older version: marked it.\n", report.Home)
	default:
		fmt.Print(report.Markdown())
	}
	return nil
}

func init() {
	upgradeCmd.Flags().BoolVar(&upgradeDryRun, "dry-run", false, "list what the upgrade would do and change nothing")
	upgradeCmd.Flags().BoolVar(&upgradeRetry, "retry", false,
		"convert again the memory files an earlier upgrade could not convert (stops the daemon)")
	upgradeCmd.AddCommand(upgradeRestoreCmd)
	rootCmd.AddCommand(upgradeCmd)
}
