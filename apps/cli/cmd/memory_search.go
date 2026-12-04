package cmd

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/rpc"
)

var memorySearchCmd = &cobra.Command{
	Use:   "search <query>",
	Short: "Search memory",
	Long: `Search memory entries, .my-context documents and task documents. A session
sees the user scope, its project and its project's org; --remote-host leaves
out the user scope.`,
	Example: `  yishan memory search --output json "permission deadlock"
  yishan memory search --output json --project-id proj_abc123 "auth"`,
	Args: cobra.ExactArgs(1),
	RunE: func(command *cobra.Command, args []string) error {
		projectID, orgID := memoryProject(command)
		params := memory.SearchParams{Query: args[0], ProjectID: projectID, OrgID: orgID}
		params.RemoteHost, _ = command.Flags().GetBool("remote-host")
		params.IncludeSuperseded, _ = command.Flags().GetBool("include-superseded")
		params.Limit, _ = command.Flags().GetInt("limit")
		var results []index.SearchResult
		if err := callMemory(rpc.MethodMemorySearch, params, &results); err != nil {
			return err
		}
		return output.PrintAny(results)
	},
}

var memoryRenderCmd = &cobra.Command{
	Use:   "render",
	Short: "Print the memory a session starts with",
	Long: `Print the <memory> block injected at the start of a session: pinned entries
and user preferences in full, then one line per org and project entry. Prints
nothing when there is no memory. --remote-host leaves out the user scope.`,
	Example: `  yishan memory render --project-id proj_abc123`,
	Args:    cobra.NoArgs,
	RunE: func(command *cobra.Command, _ []string) error {
		projectID, orgID := memoryProject(command)
		params := memory.RenderParams{ProjectID: projectID, OrgID: orgID}
		params.RemoteHost, _ = command.Flags().GetBool("remote-host")
		params.Budget, _ = command.Flags().GetInt("budget")
		var result memory.RenderResult
		if err := callMemory(rpc.MethodMemoryRender, params, &result); err != nil {
			return err
		}
		if output.IsJSON() {
			return output.PrintAny(result)
		}
		fmt.Print(result.Text)
		return nil
	},
}

var memoryHistoryCmd = &cobra.Command{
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
		if err := callMemory(rpc.MethodMemoryHistory, params, &changes); err != nil {
			return err
		}
		return output.PrintAny(changes)
	},
}

var memoryUndoCmd = &cobra.Command{
	Use:   "undo <batch-id>",
	Short: "Undo a batch of memory changes",
	Long: `Revert every change of a batch, newest first. Refused, changing nothing, when
an entry changed after the batch.`,
	Args: cobra.ExactArgs(1),
	RunE: func(_ *cobra.Command, args []string) error {
		var result memory.UndoResult
		if err := callMemory(rpc.MethodMemoryUndo, memory.UndoParams{BatchID: strings.TrimSpace(args[0])},
			&result); err != nil {
			return err
		}
		return output.PrintAny(result)
	},
}

var memoryReconcileCmd = &cobra.Command{
	Use:     "reconcile",
	Short:   "Rebuild the memory index from disk",
	Long:    `Rebuild the memory search index from the entry files and documents on disk.`,
	Example: `  yishan memory reconcile`,
	Args:    cobra.NoArgs,
	RunE: func(_ *cobra.Command, _ []string) error {
		var result memory.ReconcileResult
		if err := callMemory(rpc.MethodMemoryReconcile, nil, &result); err != nil {
			return err
		}
		return output.PrintAny(result)
	},
}

func registerMemorySearchFlags() {
	for _, command := range []*cobra.Command{memorySearchCmd, memoryRenderCmd} {
		addMemoryProjectFlags(command)
		command.Flags().Bool("remote-host", false, "a remote host session: leave out the user scope")
	}
	memorySearchCmd.Flags().Bool("include-superseded", false, "also match superseded entries")
	memorySearchCmd.Flags().Int("limit", 20, "maximum number of results")
	memoryRenderCmd.Flags().Int("budget", 0, "size limit in characters (default 8000)")
	addMemoryTargetFlags(memoryHistoryCmd)
	memoryHistoryCmd.Flags().Int64("before-id", 0, "only changes older than this change id")
	memoryHistoryCmd.Flags().Int("limit", 50, "maximum number of changes")
	for _, command := range []*cobra.Command{
		memorySearchCmd, memoryRenderCmd, memoryHistoryCmd, memoryUndoCmd, memoryReconcileCmd,
	} {
		memoryCmd.AddCommand(command)
	}
}

func init() {
	registerMemorySearchFlags()
}
