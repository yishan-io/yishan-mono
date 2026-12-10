package cmd

import (
	"os"
	"path/filepath"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/subscriptionusage/claude"
)

// newClaudeStatusLineCommand builds the status line the claude wrapper gives
// Claude Code: it leaves the rate limits for the daemon and prints the user's
// own status line. It never fails, so the status line never breaks.
func newClaudeStatusLineCommand() *cobra.Command {
	command := &cobra.Command{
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
				ClaudeConfigDir: claude.ConfigDir(),
			}
			statusLine.Run(cmd.Context(), os.Stdin, os.Stdout)
			return nil
		},
	}
	return command
}
