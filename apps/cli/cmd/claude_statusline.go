package cmd

import (
	"os"
	"path/filepath"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/subscriptionusage/claude"
)

// claudeConfigDirEnvKey moves Claude Code's user config directory.
const claudeConfigDirEnvKey = "CLAUDE_CONFIG_DIR"

// claudeStatusLineCmd is the status line the claude wrapper gives Claude
// Code: it leaves the rate limits for the daemon and prints the user's own
// status line. It never fails, so the status line never breaks.
var claudeStatusLineCmd = &cobra.Command{
	Use:    claude.StatusLineCommandName,
	Hidden: true,
	Short:  "Claude Code status line of Yishan terminals",
	Args:   cobra.NoArgs,
	RunE: func(cmd *cobra.Command, _ []string) error {
		runDir, err := config.RunDir()
		if err != nil {
			return nil //nolint:nilerr // without a home there is no feed; the status line still must not fail
		}
		statusLine := claude.StatusLine{
			FeedPath:        filepath.Join(runDir, claude.StatusLineFileName),
			ClaudeConfigDir: claudeConfigDir(),
		}
		statusLine.Run(cmd.Context(), os.Stdin, os.Stdout)
		return nil
	},
}

// claudeConfigDir is Claude Code's user config directory.
func claudeConfigDir() string {
	if dir := os.Getenv(claudeConfigDirEnvKey); dir != "" {
		return dir
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".claude")
}

func init() {
	rootCmd.AddCommand(claudeStatusLineCmd)
}
