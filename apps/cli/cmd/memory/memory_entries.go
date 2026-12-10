package memory

import (
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/rpc"
)

const memoryScopeHelp = `The scope comes from --scope (user or project; default project). The
project comes from --project-id or $YISHAN_PROJECT_ID.`

func (r *runner) newListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "list",
		Short:   "List the memory entries of one scope",
		Long:    "List the entries of one memory scope, pinned first, then the newest.\n\n" + memoryScopeHelp,
		Example: `  yishan memory list --scope user --output json`,
		Args:    cobra.NoArgs,
		RunE: func(command *cobra.Command, _ []string) error {
			target, err := memoryTarget(command)
			if err != nil {
				return err
			}
			superseded, _ := command.Flags().GetBool("include-superseded")
			var entries []memory.EntryView
			if err := r.callMemory(rpc.MethodMemoryList, memory.ListParams{
				TargetParams: target, IncludeSuperseded: superseded,
			}, &entries); err != nil {
				return err
			}
			return output.PrintAny(entries)
		},
	}
	addMemoryTargetFlags(command)
	command.Flags().Bool("include-superseded", false, "also list superseded entries")
	return command
}

func (r *runner) newGetCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "get <slug>",
		Short:   "Show one memory entry",
		Long:    "Show one memory entry in full.\n\n" + memoryScopeHelp,
		Example: `  yishan memory get squash-merge-on-main --output json`,
		Args:    cobra.ExactArgs(1),
		RunE: func(command *cobra.Command, args []string) error {
			target, err := memoryTarget(command)
			if err != nil {
				return err
			}
			var view memory.EntryView
			if err := r.callMemory(rpc.MethodMemoryGet, memory.EntryParams{TargetParams: target, Slug: args[0]},
				&view); err != nil {
				return err
			}
			return output.PrintAny(view)
		},
	}
	addMemoryTargetFlags(command)
	return command
}

func (r *runner) newSaveCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "save",
		Short: "Save a memory entry",
		Long: `Save one durable fact as a memory entry. Without --slug a new entry is
created and named after its title; with --slug that entry is updated (or
created under that name). The body comes from --body, --file <path> or --file -.

` + memoryScopeHelp,
		Example: `  yishan memory save --type decision --title "Squash merge on main" \
    --body "Main only takes squash merges. Why: linear history. How to apply: rebase open PRs after a merge."
  yishan memory save --scope user --type preference --title "Reply in Chinese" --file -`,
		Args: cobra.NoArgs,
		RunE: r.runMemorySave,
	}
	addMemoryTargetFlags(command)
	addMemoryActorFlag(command)
	registerMemorySaveFlags(command)
	return command
}

func (r *runner) runMemorySave(command *cobra.Command, _ []string) error {
	target, err := memoryTarget(command)
	if err != nil {
		return err
	}
	body, err := cmdutil.ReadContentInput(command, "body")
	if err != nil {
		return err
	}
	params := memory.SaveParams{TargetParams: target, OriginParams: memoryOrigin(command), Body: body}
	rawType, _ := command.Flags().GetString("type")
	params.Type = entry.Type(strings.TrimSpace(rawType))
	params.Title, _ = command.Flags().GetString("title")
	params.Slug, _ = command.Flags().GetString("slug")
	params.Source, _ = command.Flags().GetString("source")
	params.Pinned, _ = command.Flags().GetBool("pinned")
	var view memory.EntryView
	if err := r.callMemory(rpc.MethodMemorySave, params, &view); err != nil {
		return err
	}
	return output.PrintAny(view)
}

func (r *runner) newSupersedeCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "supersede <slug> --by <slug>",
		Short: "Mark a memory entry as replaced by another",
		Long: `Mark an entry as superseded by another active entry of the same scope. The
entry is kept for history and search but no longer injected.

` + memoryScopeHelp,
		Example: `  yishan memory supersede merge-commits-on-main --by squash-merge-on-main`,
		Args:    cobra.ExactArgs(1),
		RunE: func(command *cobra.Command, args []string) error {
			target, err := memoryTarget(command)
			if err != nil {
				return err
			}
			by, _ := command.Flags().GetString("by")
			if strings.TrimSpace(by) == "" {
				return cmdutil.NewUsageError("--by is required")
			}
			var view memory.EntryView
			if err := r.callMemory(rpc.MethodMemorySupersede, memory.SupersedeParams{
				TargetParams: target, OriginParams: memoryOrigin(command), Slug: args[0], By: by,
			}, &view); err != nil {
				return err
			}
			return output.PrintAny(view)
		},
	}
	addMemoryTargetFlags(command)
	addMemoryActorFlag(command)
	command.Flags().String("by", "", "slug of the entry that replaces it")
	return command
}

func (r *runner) newDeleteCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "delete <slug>",
		Short: "Delete a memory entry",
		Long: `Delete one memory entry. Prefer supersede for a fact that changed; delete is
for entries that were wrong. 'yishan memory undo' brings it back.

` + memoryScopeHelp,
		Args: cobra.ExactArgs(1),
		RunE: func(command *cobra.Command, args []string) error {
			target, err := memoryTarget(command)
			if err != nil {
				return err
			}
			var result rpc.OKResult
			if err := r.callMemory(rpc.MethodMemoryDelete, memory.DeleteParams{
				TargetParams: target, OriginParams: memoryOrigin(command), Slug: args[0],
			}, &result); err != nil {
				return err
			}
			return output.PrintAny(result)
		},
	}
	addMemoryTargetFlags(command)
	addMemoryActorFlag(command)
	return command
}

// memoryOrigin reads --actor; commands run by agents record "agent".
func memoryOrigin(command *cobra.Command) memory.OriginParams {
	actor, _ := command.Flags().GetString("actor")
	return memory.OriginParams{Actor: strings.TrimSpace(actor)}
}

// addMemoryActorFlag adds --actor to a command that changes memory.
func addMemoryActorFlag(command *cobra.Command) {
	command.Flags().String("actor", memory.ActorAgent, "who makes the change: agent or user")
}

// registerMemorySaveFlags adds the entry fields of memory save.
func registerMemorySaveFlags(command *cobra.Command) {
	command.Flags().String("type", "", "entry type: decision, discovery, preference or convention")
	command.Flags().String("title", "", "one-line title")
	command.Flags().String("slug", "", "entry name to update or create (default: from the title)")
	command.Flags().String("body", "", "entry body: the fact, why, and how to apply it")
	command.Flags().String("file", "", "read the body from a file, or - for stdin")
	command.Flags().String("source", "", "where the fact came from, such as session <id>")
	command.Flags().Bool("pinned", false, "always inject this entry in full")
}
