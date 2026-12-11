package task

import (
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/localtask/taskclient"
)

func (r *runner) newStartCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "start",
		Short: "Create a Local Task",
		Long: `Create a Local Task in an explicit project scope.

The project scope comes from --project-id or YISHAN_PROJECT_ID. Pass --global to
create a task that belongs to no project. Requires a running daemon.`,
		Example: `  yishan task start --project-id <id> --title "Fix login" --goal "Repair login" ` +
			`--acceptance-criterion "Login works"
  yishan task start --global --title "Read the release notes" --output json`,
		Args: cobra.NoArgs,
		RunE: r.runTaskStart,
	}
	registerTaskStartFlags(command)
	return command
}

func (r *runner) newListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "list",
		Short: "List Local Tasks in the resolved scope",
		Long:  `List Local Tasks. The project scope comes from --project-id, YISHAN_PROJECT_ID, or --global.`,
		Example: `  yishan task list --project-id <id> --status progressing
  yishan task list --global --output json`,
		Args: cobra.NoArgs,
		RunE: r.runTaskList,
	}
	registerTaskListFlags(command)
	return command
}

func (r *runner) newSearchCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "search <query>",
		Short: "Search Local Task metadata",
		Long:  `Search Local Task titles and descriptions within the resolved scope.`,
		Example: `  yishan task search --project-id <id> "login"
  yishan task search --global --output json "release"`,
		Args: cobra.ExactArgs(1),
		RunE: r.runTaskSearch,
	}
	registerTaskListFlags(command)
	return command
}

func (r *runner) newReadCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "read <id>",
		Short: "Read a Local Task brief or context document",
		Long: `Read one Local Task.

Without --document it prints the synthetic task brief. With --document it prints
the notes, plan, or outcome document from the daemon-derived context directory.`,
		Example: `  yishan task read <task-id>
  yishan task read <task-id> --document plan --output json`,
		Args: cobra.ExactArgs(1),
		RunE: r.runTaskRead,
	}
	registerTaskReadFlags(command)
	return command
}

func (r *runner) newUpdateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "update <id>",
		Short: "Update Local Task metadata",
		Long: `Update task metadata and set new, progressing, or cancelled status.
Use "yishan task finish" to mark a task done.`,
		Example: `  yishan task update <task-id> --status progressing
  yishan task update <task-id> --title "Repair login" --priority high`,
		Args: cobra.ExactArgs(1),
		RunE: r.runTaskUpdate,
	}
	registerTaskUpdateFlags(command)
	return command
}

func (r *runner) newLinkWorkspaceCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "link-workspace <id>",
		Short:   "Link a Local Task to a workspace",
		Long:    `Associate an existing Local Task with a workspace without starting a run.`,
		Example: `  yishan task link-workspace <task-id> --workspace-id <workspace-id>`,
		Args:    cobra.ExactArgs(1),
		RunE:    r.runTaskLinkWorkspace,
	}
	registerTaskLinkWorkspaceFlags(command)
	return command
}

func (r *runner) newTemplateReadCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "template-read",
		Short: "Read the Agent default task description template",
		Long:  `Print the Agent default task description template structure.`,
		Args:  cobra.NoArgs,
		RunE:  r.runTaskTemplateRead,
	}
	return command
}

func (r *runner) runTaskStart(command *cobra.Command, _ []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	input, err := buildTaskStartInput(command, scope)
	if err != nil {
		return err
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		task, err := client.Start(input.create, input.workspaceID)
		if err != nil {
			return err
		}
		return output.PrintAny(task)
	})
}

func (r *runner) runTaskList(command *cobra.Command, _ []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	request, err := buildTaskListRequest(command, scope)
	if err != nil {
		return err
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		tasks, err := client.List(request)
		if err != nil {
			return err
		}
		return output.PrintAny(tasks)
	})
}

func (r *runner) runTaskSearch(command *cobra.Command, args []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	request, err := buildTaskListRequest(command, scope)
	if err != nil {
		return err
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		search := taskclient.SearchRequest{ListRequest: request, Query: strings.TrimSpace(args[0])}
		if search.Query == "" {
			return cmdutil.NewUsageError("search query must not be empty")
		}
		tasks, err := client.Search(search)
		if err != nil {
			return err
		}
		return output.PrintAny(tasks)
	})
}

func (r *runner) runTaskRead(command *cobra.Command, args []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	document, err := cmdutil.FlagString(command, "document")
	if err != nil {
		return err
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		task, resolveErr := loadScopedTask(client, args[0])
		if resolveErr != nil {
			return resolveErr
		}
		if document == "task" {
			return printTaskDocument(task.ID, "task", localtask.FormatBrief(task))
		}
		result, err := client.ReadDocument(task.ID, document)
		if err != nil {
			return err
		}
		return printTaskDocument(result.ID, result.Document, result.Content)
	})
}

func (r *runner) runTaskUpdate(command *cobra.Command, args []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	update, err := buildTaskUpdateRequest(command)
	if err != nil {
		return err
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		task, resolveErr := loadScopedTask(client, args[0])
		if resolveErr != nil {
			return resolveErr
		}
		update.ID = task.ID
		updated, err := client.Update(update)
		if err != nil {
			return err
		}
		return output.PrintAny(updated)
	})
}

func (r *runner) runTaskLinkWorkspace(command *cobra.Command, args []string) error {
	scope, err := readTaskScopeFlags(command)
	if err != nil {
		return err
	}
	workspaceID, err := cmdutil.FlagString(command, "workspace-id")
	if err != nil {
		return err
	}
	if workspaceID == "" {
		return cmdutil.NewUsageError("--workspace-id is required")
	}
	return r.withTaskDaemon(scope, func(client taskclient.Client) error {
		task, resolveErr := loadScopedTask(client, args[0])
		if resolveErr != nil {
			return resolveErr
		}
		link, err := client.LinkWorkspace(task.ID, workspaceID)
		if err != nil {
			return err
		}
		return output.PrintAny(link)
	})
}

func (r *runner) runTaskTemplateRead(_ *cobra.Command, _ []string) error {
	return r.withTaskDaemon(taskclient.Scope{}, func(client taskclient.Client) error {
		templates, template, ok, err := client.AgentTemplate()
		if err != nil {
			return err
		}
		if !ok {
			return cmdutil.NewUsageError("no task templates available (agentDefaultId %q)", templates.AgentDefaultID)
		}
		return output.PrintAny(map[string]any{
			"agentDefaultId": templates.AgentDefaultID,
			"template":       template,
		})
	})
}

// registerTaskStartFlags registers the task creation flags.
func registerTaskStartFlags(command *cobra.Command) {
	addTaskScopeFlags(command)
	command.Flags().String("title", "", "task title (required)")
	command.Flags().String("description", "", "free-form task description")
	command.Flags().String("goal", "", "goal section of the task description")
	command.Flags().String("context", "", "context section of the task description")
	command.Flags().StringArray("acceptance-criterion", nil, "acceptance criterion (repeatable)")
	command.Flags().String("priority", "", "task priority: low, medium, or high")
	command.Flags().String("external-url", "", "http(s) link to the issue the task came from (Jira, Linear, GitHub)")
	command.Flags().StringArray("tag", nil, "task tag (repeatable)")
	command.Flags().String("workspace-id", "", "workspace ID to link after creation")
}

// registerTaskListFlags registers the shared list and search filters.
func registerTaskListFlags(command *cobra.Command) {
	addTaskScopeFlags(command)
	command.Flags().StringArray("status", nil, "status filter (repeatable): new, progressing, done, cancelled")
	command.Flags().String("priority", "", "priority filter: low, medium, or high")
	command.Flags().String("workspace-id", "", "workspace ID filter")
	command.Flags().StringArray("tag", nil, "tag filter (repeatable)")
}

// registerTaskReadFlags registers the task read flags.
func registerTaskReadFlags(command *cobra.Command) {
	addTaskScopeFlags(command)
	command.Flags().String("document", "task", "document to read: task, notes, plan, or outcome")
}

// registerTaskUpdateFlags registers the metadata update flags.
func registerTaskUpdateFlags(command *cobra.Command) {
	addTaskScopeFlags(command)
	command.Flags().String("title", "", "new task title")
	command.Flags().String("description", "", "new task description")
	command.Flags().String("status", "", "new status: new, progressing, or cancelled")
	command.Flags().String("priority", "", "new priority: low, medium, or high")
	command.Flags().String("external-url", "", "new http(s) issue link; pass \"\" to clear it")
	command.Flags().StringArray("tag", nil, "replacement tag set (repeatable)")
}

// registerTaskLinkWorkspaceFlags registers the workspace link flags.
func registerTaskLinkWorkspaceFlags(command *cobra.Command) {
	addTaskScopeFlags(command)
	command.Flags().String("workspace-id", "", "workspace ID to link (required)")
}

func readTaskScopeFlags(command *cobra.Command) (taskclient.Scope, error) {
	projectID, err := cmdutil.FlagString(command, "project-id")
	if err != nil {
		return taskclient.Scope{}, err
	}
	global, err := command.Flags().GetBool("global")
	if err != nil {
		return taskclient.Scope{}, err
	}
	return resolveTaskScope(projectID, global)
}
