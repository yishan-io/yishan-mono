package task

import (
	"slices"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/localtask/taskclient"
)

// taskStartInput is the validated create request plus an optional workspace link.
type taskStartInput struct {
	create      localtask.CreateParams
	workspaceID string
}

// addTaskScopeFlags registers the explicit scope flags every task command shares.
func addTaskScopeFlags(command *cobra.Command) {
	command.Flags().String("project-id", "", "project ID (defaults to YISHAN_PROJECT_ID)")
	command.Flags().Bool("global", false, "use the global scope instead of a project")
}

func buildTaskStartInput(command *cobra.Command, scope taskclient.Scope) (taskStartInput, error) {
	title, err := cmdutil.FlagString(command, "title")
	if err != nil {
		return taskStartInput{}, err
	}
	if title == "" {
		return taskStartInput{}, cmdutil.NewUsageError("--title is required")
	}
	description, err := buildTaskDescription(command)
	if err != nil {
		return taskStartInput{}, err
	}
	priority, err := readTaskPriority(command)
	if err != nil {
		return taskStartInput{}, err
	}
	tags, err := cmdutil.FlagStringArray(command, "tag")
	if err != nil {
		return taskStartInput{}, err
	}
	input := taskStartInput{create: localtask.CreateParams{
		ProjectID:   scope.ProjectID,
		Title:       title,
		Description: description,
		Priority:    priority,
		Tags:        cmdutil.NonEmptyValues(tags),
	}}
	return input, readTaskStartLinks(command, &input)
}

// readTaskStartLinks reads the optional external URL and workspace to link.
func readTaskStartLinks(command *cobra.Command, input *taskStartInput) error {
	externalURL, err := cmdutil.FlagString(command, "external-url")
	if err != nil {
		return err
	}
	input.create.ExternalURL = externalURL
	input.workspaceID, err = cmdutil.FlagString(command, "workspace-id")
	return err
}

// buildTaskDescription builds the same description sections Pi task tools use.
// A free-form description and section inputs are mutually exclusive.
func buildTaskDescription(command *cobra.Command) (string, error) {
	description, err := cmdutil.FlagString(command, "description")
	if err != nil {
		return "", err
	}
	goal, err := cmdutil.FlagString(command, "goal")
	if err != nil {
		return "", err
	}
	contextText, err := cmdutil.FlagString(command, "context")
	if err != nil {
		return "", err
	}
	criteria, err := cmdutil.FlagStringArray(command, "acceptance-criterion")
	if err != nil {
		return "", err
	}
	if slices.Contains(criteria, "") {
		return "", cmdutil.NewUsageError("--acceptance-criterion must not be empty")
	}
	if description != "" && (goal != "" || contextText != "" || len(criteria) > 0) {
		return "", cmdutil.NewUsageError("provide --description or --goal/--context/--acceptance-criterion, not both")
	}
	if description != "" {
		return description, nil
	}
	return taskclient.DescriptionSections(goal, contextText, criteria), nil
}

func buildTaskListRequest(command *cobra.Command, scope taskclient.Scope) (taskclient.ListRequest, error) {
	statuses, err := cmdutil.FlagStringArray(command, "status")
	if err != nil {
		return taskclient.ListRequest{}, err
	}
	if err := validateTaskStatuses(statuses); err != nil {
		return taskclient.ListRequest{}, err
	}
	priority, err := readTaskPriority(command)
	if err != nil {
		return taskclient.ListRequest{}, err
	}
	workspaceID, err := cmdutil.FlagString(command, "workspace-id")
	if err != nil {
		return taskclient.ListRequest{}, err
	}
	tags, err := cmdutil.FlagStringArray(command, "tag")
	if err != nil {
		return taskclient.ListRequest{}, err
	}
	return taskclient.ListRequest{
		ProjectID:   scope.ProjectID,
		Status:      statuses,
		Priority:    string(priority),
		WorkspaceID: workspaceID,
		Tags:        cmdutil.NonEmptyValues(tags),
	}, nil
}

func buildTaskUpdateRequest(command *cobra.Command) (localtask.UpdateParams, error) {
	update := localtask.UpdateParams{}
	hasChange := false
	for _, apply := range taskUpdateApplyFunctions() {
		changed, err := apply(command, &update)
		if err != nil {
			return update, err
		}
		hasChange = hasChange || changed
	}
	if !hasChange {
		return update, cmdutil.NewUsageError(
			"no update fields given: pass --title, --description, --status, --priority, --external-url, or --tag",
		)
	}
	return update, nil
}

// taskUpdateApplyFunctions lists the field appliers in flag order.
func taskUpdateApplyFunctions() []func(*cobra.Command, *localtask.UpdateParams) (bool, error) {
	return []func(*cobra.Command, *localtask.UpdateParams) (bool, error){
		applyTaskTitleUpdate, applyTaskDescriptionUpdate, applyTaskStatusUpdate,
		applyTaskPriorityUpdate, applyTaskExternalURLUpdate, applyTaskTagsUpdate,
	}
}

func applyTaskTitleUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("title") {
		return false, nil
	}
	title, err := cmdutil.FlagString(command, "title")
	if err != nil {
		return false, err
	}
	if title == "" {
		return false, cmdutil.NewUsageError("--title must not be empty")
	}
	update.Title = &title
	return true, nil
}

func applyTaskDescriptionUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("description") {
		return false, nil
	}
	description, err := cmdutil.FlagString(command, "description")
	if err != nil {
		return false, err
	}
	update.Description = &description
	return true, nil
}

func applyTaskStatusUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("status") {
		return false, nil
	}
	status, err := readTaskUpdateStatus(command)
	if err != nil {
		return false, err
	}
	update.Status = &status
	return true, nil
}

func applyTaskPriorityUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("priority") {
		return false, nil
	}
	priority, err := readTaskPriority(command)
	if err != nil {
		return false, err
	}
	update.Priority = &priority
	return true, nil
}

// applyTaskExternalURLUpdate sets the source link; an empty value clears it.
func applyTaskExternalURLUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("external-url") {
		return false, nil
	}
	externalURL, err := cmdutil.FlagString(command, "external-url")
	if err != nil {
		return false, err
	}
	update.ExternalURL = &externalURL
	return true, nil
}

func applyTaskTagsUpdate(command *cobra.Command, update *localtask.UpdateParams) (bool, error) {
	if !command.Flags().Changed("tag") {
		return false, nil
	}
	tags, err := cmdutil.FlagStringArray(command, "tag")
	if err != nil {
		return false, err
	}
	tags = cmdutil.NonEmptyValues(tags)
	update.Tags = &tags
	return true, nil
}

func readTaskUpdateStatus(command *cobra.Command) (localtask.Status, error) {
	raw, err := cmdutil.FlagString(command, "status")
	if err != nil {
		return "", err
	}
	status := localtask.Status(raw)
	switch status {
	case localtask.StatusNew, localtask.StatusProgressing, localtask.StatusCancelled:
		return status, nil
	case localtask.StatusDone:
		return "", cmdutil.NewUsageError("task update cannot set done: use \"yishan task finish <id>\"")
	default:
		return "", cmdutil.NewUsageError("invalid --status %q: use new, progressing, or cancelled", raw)
	}
}

func readTaskPriority(command *cobra.Command) (localtask.Priority, error) {
	raw, err := cmdutil.FlagString(command, "priority")
	if err != nil {
		return "", err
	}
	priority := localtask.Priority(raw)
	switch priority {
	case "":
		return "", nil
	case localtask.PriorityLow, localtask.PriorityMedium, localtask.PriorityHigh:
		return priority, nil
	default:
		return "", cmdutil.NewUsageError("invalid --priority %q: use low, medium, or high", raw)
	}
}

func validateTaskStatuses(statuses []string) error {
	for _, raw := range statuses {
		status := localtask.Status(raw)
		switch status {
		case localtask.StatusNew, localtask.StatusProgressing, localtask.StatusDone, localtask.StatusCancelled:
		case "":
			return cmdutil.NewUsageError("--status must not be empty")
		default:
			return cmdutil.NewUsageError("invalid --status %q: use new, progressing, done, or cancelled", raw)
		}
	}
	return nil
}

// printTaskDocument prints document text for humans and a JSON envelope for agents.
func printTaskDocument(id string, document string, content string) error {
	if !output.IsJSON() {
		cmdutil.PrintContent(content)
		return nil
	}
	return output.PrintAny(map[string]any{"id": id, "document": document, "content": content})
}
