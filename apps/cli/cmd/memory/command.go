package memory

import (
	"context"
	"fmt"
	"os"
	"strings"
	"yishan/apps/cli/cmd/cmdutil"
	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonclient"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/memory"
)

// runner runs the memory commands against the daemon.
type runner struct {
	// connect opens the daemon connection; tests replace it with a fake.
	connect func(ctx context.Context) (daemonclient.Conn, error)
}

// NewCommand builds the `yishan memory` command group.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	r := &runner{connect: func(ctx context.Context) (daemonclient.Conn, error) {
		return connectStartingDaemon(ctx, deps)
	}}
	command := &cobra.Command{
		Use:   "memory",
		Short: "Read and write Yishan memory",
		Long: `Read and write durable memory: one fact per entry, in the user, org or project scope.

Every command goes through the daemon, which is the only writer of memory; a
stopped daemon is started first.`,
	}
	command.AddCommand(
		r.newListCommand(), r.newGetCommand(), r.newSaveCommand(), r.newSupersedeCommand(), r.newDeleteCommand(),
		r.newExtractCommand(), newReadCommand(),
		r.newSearchCommand(), r.newRenderCommand(), r.newHistoryCommand(), r.newUndoCommand(),
		r.newReconcileCommand(),
	)
	return command
}

// connectStartingDaemon connects to the daemon, starting it when no daemon
// process is running. It skips the health probe, so a busy daemon is used,
// never replaced.
func connectStartingDaemon(ctx context.Context, deps *cmdutil.Deps) (daemonclient.Conn, error) {
	wsURL, err := daemonctl.LocateOrStart(func() (daemonruntime.State, error) {
		state, _, startErr := deps.StartHomeDaemon()
		if startErr != nil {
			return state, fmt.Errorf("start daemon for memory: %w", startErr)
		}
		return state, nil
	})
	if err != nil {
		return nil, err
	}
	return daemonclient.Connect(ctx, deps.DialPersistent, wsURL)
}

// callMemory makes one memory RPC call.
func (r *runner) callMemory(method string, params any, out any) error {
	client, err := r.connect(context.Background())
	if err != nil {
		return err
	}
	defer client.Close()
	return client.Call(method, params, out)
}

// addMemoryProjectFlags adds the flag naming the session's project.
func addMemoryProjectFlags(command *cobra.Command) {
	command.Flags().String("project-id", "", "project ID (defaults to $YISHAN_PROJECT_ID)")
}

// addMemoryTargetFlags adds --scope and the project flag.
func addMemoryTargetFlags(command *cobra.Command) {
	command.Flags().String("scope", string(memory.ScopeProject), "memory scope: user or project")
	addMemoryProjectFlags(command)
}

// memoryProject reads --project-id, falling back to $YISHAN_PROJECT_ID.
func memoryProject(command *cobra.Command) string {
	projectID, _ := command.Flags().GetString("project-id")
	if projectID = strings.TrimSpace(projectID); projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(cmdutil.ProjectIDEnvKey))
	}
	return projectID
}

// memoryTarget reads the target directory of a command.
func memoryTarget(command *cobra.Command) (memory.TargetParams, error) {
	raw, _ := command.Flags().GetString("scope")
	scope := memory.Scope(strings.TrimSpace(raw))
	projectID := memoryProject(command)
	switch scope {
	case memory.ScopeUser:
		return memory.TargetParams{Scope: scope}, nil
	case memory.ScopeProject:
		if projectID == "" {
			return memory.TargetParams{}, cmdutil.NewUsageError(
				"the project scope needs --project-id or $%s", cmdutil.ProjectIDEnvKey,
			)
		}
	default:
		return memory.TargetParams{}, cmdutil.NewUsageError("--scope must be user or project")
	}
	return memory.TargetParams{Scope: scope, ProjectID: projectID}, nil
}
