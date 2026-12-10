// Package upgrade holds `yishan upgrade`, which upgrades the Yishan home.
package upgrade

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade"
)

// runner runs the upgrade, which rereads the CLI config when the home moved.
type runner struct {
	deps *cmdutil.Deps
}

// NewCommand builds the `yishan upgrade` command.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	return (&runner{deps: deps}).newUpgradeCommand()
}

// upgradeFlags are the mode flags of yishan upgrade.
type upgradeFlags struct {
	dryRun bool
	retry  bool
	check  bool
}

// registerUpgradeFlags adds the mode flags of yishan upgrade.
func registerUpgradeFlags(command *cobra.Command) {
	command.Flags().Bool("dry-run", false, "list what the upgrade would do and change nothing")
	command.Flags().Bool("check", false,
		"only compare the home's layout with the one this version reads (reads the marker only)")
	command.Flags().Bool("retry", false,
		"do again what an earlier upgrade listed as problems (stops the daemon)")
}

// readUpgradeFlags reads the mode flags of yishan upgrade.
func readUpgradeFlags(command *cobra.Command) (upgradeFlags, error) {
	var flags upgradeFlags
	var err error
	if flags.dryRun, err = command.Flags().GetBool("dry-run"); err != nil {
		return flags, err
	}
	if flags.retry, err = command.Flags().GetBool("retry"); err != nil {
		return flags, err
	}
	flags.check, err = command.Flags().GetBool("check")
	return flags, err
}

func (r *runner) newUpgradeCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "upgrade",
		Short: "Upgrade the Yishan home to the layout of this version",
		Long: `Back up the data of an older Yishan version and convert it to the layout
this version reads. The daemon commands start, run and restart do this on
their own; this command runs it by hand. The backup goes to backups/ in the
Yishan home, and "yishan upgrade restore" puts it back.`,
		Example: `  yishan upgrade --check --output json
  yishan upgrade --dry-run
  yishan upgrade
  yishan upgrade --retry`,
		Args: cobra.NoArgs,
		RunE: r.runUpgrade,
	}
	registerUpgradeFlags(command)
	command.AddCommand(newRestoreCommand())
	return command
}

func newRestoreCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "restore <backup>",
		Short: "Put the home back as it was before an upgrade",
		Long: `Stop the daemon, set aside what the upgrade created and copy the backed-up
files back. <backup> is a directory name under backups/ in the Yishan home.
Install the older Yishan version afterwards.`,
		Example: `  yishan upgrade restore 0.27-20261205-153000`,
		Args:    cobra.ExactArgs(1),
		RunE:    restoreUpgrade,
	}
	return command
}

func (r *runner) runUpgrade(cmd *cobra.Command, _ []string) error {
	flags, err := readUpgradeFlags(cmd)
	if err != nil {
		return err
	}
	home, err := config.HomeDir()
	if err != nil {
		return err
	}
	if flags.check {
		return checkLayout(home)
	}
	if flags.dryRun {
		plan, err := upgrade.Check(home)
		if err != nil {
			return err
		}
		return printUpgradePlan(plan)
	}
	return r.applyUpgrade(cmd, home, flags.retry)
}

// applyUpgrade upgrades the home and rereads the credential file when it
// moved.
func (r *runner) applyUpgrade(cmd *cobra.Command, home string, retry bool) error {
	ctx := cmd.Context()
	if ctx == nil {
		ctx = context.Background()
	}
	report, err := upgrade.Run(ctx, home, upgrade.Options{Retry: retry})
	if err != nil {
		return err
	}
	if report.Status == upgrade.StatusUpgraded {
		if err := r.deps.ReadConfig(); err != nil {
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
	case plan.Fresh():
		fmt.Printf("%s has no data of an older version: the upgrade only marks it.\n", plan.Home)
		return nil
	}
	fmt.Printf("The upgrade of %s (layout %d) backs up what it changes, then:\n", plan.Home, plan.Layout)
	for _, step := range plan.Steps {
		fmt.Printf("Layout %d (Yishan %s):\n", step.To, step.Release)
		lines := step.Plan.Describe()
		if len(lines) == 0 {
			lines = []string{"nothing to change"}
		}
		for _, line := range lines {
			fmt.Printf("  %s\n", line)
		}
	}
	return nil
}

// checkLayout prints how the layout of the home compares with the one this
// build reads.
func checkLayout(home string) error {
	check, err := upgrade.CheckLayout(home)
	if err != nil {
		return err
	}
	if output.IsJSON() {
		return output.PrintAny(check)
	}
	if check.NeedsUpgrade {
		fmt.Printf("%s has layout %d; this version reads layout %d: run yishan upgrade.\n", home, check.Layout,
			check.CurrentLayout)
		return nil
	}
	fmt.Printf("%s has the current layout (%d).\n", home, check.Layout)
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
