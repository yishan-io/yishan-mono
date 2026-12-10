// Package task holds the `yishan task` commands for Local Tasks.
package task

import (
	"context"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/daemonclient"
)

// runner runs the task commands against the daemon.
type runner struct {
	// connect opens the daemon connection; tests replace it with a fake.
	connect func(ctx context.Context) (daemonclient.Conn, error)
}

// NewCommand builds the `yishan task` command group.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	r := &runner{connect: deps.ConnectStreaming}
	command := &cobra.Command{
		Use:   "task",
		Short: "Manage local tasks",
	}
	command.AddCommand(
		r.newStartCommand(), r.newListCommand(), r.newSearchCommand(), r.newReadCommand(), r.newUpdateCommand(),
	)
	command.AddCommand(r.newLinkWorkspaceCommand(), r.newTemplateReadCommand())
	command.AddCommand(r.newWriteCommand(), r.newAppendNoteCommand(), r.newFinishCommand())
	return command
}
