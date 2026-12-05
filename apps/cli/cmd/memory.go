package cmd

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"strconv"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/memory"
)

var memoryCmd = &cobra.Command{
	Use:   "memory",
	Short: "Read and write Yishan memory",
	Long: `Read and write durable memory: one fact per entry, in the user, org or project scope.

Every command goes through the daemon, which is the only writer of memory; a
stopped daemon is started first.`,
}

// newMemoryDaemonClient connects to the daemon, starting it when no daemon
// process is running. It skips the health probe, so a busy daemon is used,
// never replaced. Tests replace it with a fake.
var newMemoryDaemonClient = func(ctx context.Context) (persistentDaemonRPCClient, error) {
	wsURL, err := daemonctl.Locate()
	if errors.Is(err, daemonctl.ErrNotRunning) {
		state, _, startErr := startHomeDaemon()
		if startErr != nil {
			return nil, fmt.Errorf("start daemon for memory: %w", startErr)
		}
		wsURL, err = "ws://"+net.JoinHostPort(state.Host, strconv.Itoa(state.Port))+"/ws", nil
	}
	if err != nil {
		return nil, err
	}
	client, err := newPersistentDaemonRPCClient(ctx, wsURL)
	if err != nil {
		return nil, fmt.Errorf("connect to daemon at %s: %w", wsURL, err)
	}
	return client, nil
}

// callMemory makes one memory RPC call.
func callMemory(method string, params any, out any) error {
	client, err := newMemoryDaemonClient(context.Background())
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
		projectID = strings.TrimSpace(os.Getenv(projectIDEnvKey))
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
			return memory.TargetParams{}, newUsageError("the project scope needs --project-id or $%s", projectIDEnvKey)
		}
	default:
		return memory.TargetParams{}, newUsageError("--scope must be user or project")
	}
	return memory.TargetParams{Scope: scope, ProjectID: projectID}, nil
}

func init() {
	rootCmd.AddCommand(memoryCmd)
}
