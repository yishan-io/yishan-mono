package memory

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/rpc"
)

func (r *runner) newSearchCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "search <query>",
		Short: "Search memory",
		Long: `Search memory entries, .my-context documents and task documents. A session
sees the user scope and its project; --remote-host leaves out the user scope.`,
		Example: `  yishan memory search --output json "permission deadlock"
  yishan memory search --output json --project-id proj_abc123 "auth"`,
		Args: cobra.ExactArgs(1),
		RunE: func(command *cobra.Command, args []string) error {
			params := memory.SearchParams{Query: args[0], ProjectID: memoryProject(command)}
			params.RemoteHost, _ = command.Flags().GetBool("remote-host")
			params.IncludeSuperseded, _ = command.Flags().GetBool("include-superseded")
			params.Limit, _ = command.Flags().GetInt("limit")
			var results []index.SearchResult
			if err := r.callMemory(rpc.MethodMemorySearch, params, &results); err != nil {
				return err
			}
			return output.PrintAny(results)
		},
	}
	addMemoryProjectFlags(command)
	addRemoteHostFlag(command)
	command.Flags().Bool("include-superseded", false, "also match superseded entries")
	command.Flags().Int("limit", 20, "maximum number of results")
	return command
}

func (r *runner) newRenderCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "render",
		Short: "Print the memory a session starts with",
		Long: `Print the <memory> block injected at the start of a session: pinned entries
and user preferences in full, then one line per project entry. Prints
nothing when there is no memory. --remote-host leaves out the user scope.
--claude-hook reads a Claude Code SessionStart hook's input from stdin, so the
daemon records what the session started with.`,
		Example: `  yishan memory render --project-id proj_abc123`,
		Args:    cobra.NoArgs,
		RunE:    r.runMemoryRender,
	}
	addMemoryProjectFlags(command)
	addRemoteHostFlag(command)
	command.Flags().Int("budget", 0, "size limit in characters (default 8000)")
	command.Flags().Bool("claude-hook", false, "read a Claude Code hook's input from stdin")
	return command
}

func (r *runner) runMemoryRender(command *cobra.Command, _ []string) error {
	params := memory.RenderParams{ProjectID: memoryProject(command)}
	if hook, _ := command.Flags().GetBool("claude-hook"); hook {
		input, err := readClaudeHookInput()
		if err != nil {
			return err
		}
		params.Agent, params.SessionID = memory.AgentClaude, input.SessionID
	}
	params.RemoteHost, _ = command.Flags().GetBool("remote-host")
	params.Budget, _ = command.Flags().GetInt("budget")
	var result memory.RenderResult
	if err := r.callMemory(rpc.MethodMemoryRender, params, &result); err != nil {
		return err
	}
	if output.IsJSON() {
		return output.PrintAny(result)
	}
	fmt.Print(result.Text)
	return nil
}

func (r *runner) newHistoryCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "history",
		Short: "List the recorded changes of one scope",
		Long: `List the changes made to one memory scope, newest first. Each change names
its batch; 'yishan memory undo <batch>' reverts a batch.

` + memoryScopeHelp,
		Args: cobra.NoArgs,
		RunE: func(command *cobra.Command, _ []string) error {
			target, err := memoryTarget(command)
			if err != nil {
				return err
			}
			params := memory.HistoryParams{TargetParams: target}
			params.BeforeID, _ = command.Flags().GetInt64("before-id")
			params.Limit, _ = command.Flags().GetInt("limit")
			var changes []memory.ChangeView
			if err := r.callMemory(rpc.MethodMemoryHistory, params, &changes); err != nil {
				return err
			}
			return output.PrintAny(changes)
		},
	}
	addMemoryTargetFlags(command)
	command.Flags().Int64("before-id", 0, "only changes older than this change id")
	command.Flags().Int("limit", 50, "maximum number of changes")
	return command
}

func (r *runner) newUndoCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "undo <batch-id>",
		Short: "Undo a batch of memory changes",
		Long: `Revert every change of a batch, newest first. Refused, changing nothing, when
an entry changed after the batch.`,
		Args: cobra.ExactArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			var result memory.UndoResult
			if err := r.callMemory(rpc.MethodMemoryUndo, memory.UndoParams{BatchID: strings.TrimSpace(args[0])},
				&result); err != nil {
				return err
			}
			return output.PrintAny(result)
		},
	}
	return command
}

func (r *runner) newReconcileCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "reconcile",
		Short:   "Rebuild the memory index from disk",
		Long:    `Rebuild the memory search index from the entry files and documents on disk.`,
		Example: `  yishan memory reconcile`,
		Args:    cobra.NoArgs,
		RunE: func(_ *cobra.Command, _ []string) error {
			var result memory.ReconcileResult
			if err := r.callMemory(rpc.MethodMemoryReconcile, nil, &result); err != nil {
				return err
			}
			return output.PrintAny(result)
		},
	}
	return command
}

// addRemoteHostFlag adds --remote-host to search and render.
func addRemoteHostFlag(command *cobra.Command) {
	command.Flags().Bool("remote-host", false, "a remote host session: leave out the user scope")
}
