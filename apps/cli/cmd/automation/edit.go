package automation

import (
	"context"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

// registerFieldFlags adds the flags create and update share.
func registerFieldFlags(command *cobra.Command) {
	flags := command.Flags()
	flags.String("name", "", "name of the automation")
	flags.String("cron", "", "five-field cron schedule, such as \"0 9 * * MON-FRI\"")
	flags.String("timezone", "", "IANA time zone of the schedule (create: defaults to this machine's)")
	flags.String("catch-up", "", "missed while the computer was off: none (skip) or latest (run once)")
	flags.String("prompt", "", "prompt each run gives an agent; may use event variables such as {{event.url}}")
	flags.String("agent", "", "agent: ys (default) or claude")
	flags.String("model", "", "model as provider/id (update: empty goes back to the default)")
	flags.Int("timeout", 0, "seconds one run may take (default 300); not for --delegate")
	flags.String("source-branch", "", "branch a delegated workspace starts from (default main)")
	registerFilterFlags(command)
}

func (r *runner) newCreateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "create",
		Short: "Create an automation that starts an agent on a schedule, a GitHub event or a webhook request",
		Long: `Create an automation that starts an agent.

A schedule runs the prompt in the project's primary workspace, or with
--delegate in a new workspace. A GitHub event or a webhook request always
delegates to a new workspace.

GitHub events: github.pr.opened, github.pr.merged, github.pr.review_submitted,
github.pr.review_comment, github.comment.created, github.issue.opened,
github.issue.labeled, github.ci.failed. They come from the project's
repository once it is turned on in the app under Settings, Event Sources.`,
		Example: `  yishan automation create --name "Weekly deps" --cron "0 9 * * MON" \
    --prompt "Check for dependency updates and report them."
  yishan automation create --name "Fix CI" --trigger github.ci.failed --branch main \
    --agent claude --prompt "Find out why {{event.url}} failed and fix it."`,
		Args: cobra.NoArgs,
		RunE: r.runCreate,
	}
	registerCreateFlags(command)
	return command
}

func registerCreateFlags(command *cobra.Command) {
	command.Flags().String("project-id", "", "project ID (defaults to YISHAN_PROJECT_ID)")
	command.Flags().String("trigger", "", "schedule (default), webhook or a GitHub event such as github.pr.opened")
	command.Flags().Bool("delegate", false, "hand the prompt to an agent in a new workspace")
	registerFieldFlags(command)
}

func (r *runner) runCreate(command *cobra.Command, _ []string) error {
	req, err := createParams(command)
	if err != nil {
		return err
	}
	return r.withBackend(func(ctx context.Context, backend backend) error {
		created, err := backend.Create(ctx, req)
		if err != nil {
			return err
		}
		return output.PrintAny(created)
	})
}

func createParams(command *cobra.Command) (rpc.AutomationCreateParams, error) {
	values, err := cmdutil.FlagStrings(command, "project-id", "name", "trigger", "cron", "timezone", "catch-up",
		"prompt")
	if err != nil {
		return rpc.AutomationCreateParams{}, err
	}
	for _, required := range []string{"name", "prompt"} {
		if values[required] == "" {
			return rpc.AutomationCreateParams{}, cmdutil.NewUsageError("--%s is required", required)
		}
	}
	projectID := values["project-id"]
	if projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(cmdutil.ProjectIDEnvKey))
	}
	if projectID == "" {
		return rpc.AutomationCreateParams{}, cmdutil.NewUsageError("pass --project-id or set YISHAN_PROJECT_ID")
	}
	var filters *rpc.AutomationTriggerFilters
	var given rpc.AutomationTriggerFilters
	if isSet, err := setFilters(command, &given); err != nil {
		return rpc.AutomationCreateParams{}, err
	} else if isSet {
		filters = &given
	}
	trigger, err := triggerOf(values["trigger"], rpc.AutomationSchedule{
		CronExpression: values["cron"], Timezone: values["timezone"], CatchUp: values["catch-up"],
	}, filters)
	if err != nil {
		return rpc.AutomationCreateParams{}, err
	}
	action, err := actionOf(command, trigger.Source)
	return rpc.AutomationCreateParams{
		ProjectID: projectID, Name: values["name"], Trigger: trigger, Action: action,
	}, err
}

// actionOf builds a new automation's action. An event from outside always
// delegates; a schedule does with --delegate.
func actionOf(command *cobra.Command, triggerSource string) (rpc.AutomationActionInput, error) {
	isDelegate, err := command.Flags().GetBool("delegate")
	if err != nil {
		return rpc.AutomationActionInput{}, err
	}
	values, err := cmdutil.FlagStrings(command, "prompt", "agent", "model", "source-branch")
	if err != nil {
		return rpc.AutomationActionInput{}, err
	}
	timeout, err := command.Flags().GetInt("timeout")
	if err != nil {
		return rpc.AutomationActionInput{}, err
	}
	var model *string
	if values["model"] != "" {
		model = new(values["model"])
	}
	if isDelegate || triggerSource != automationsvc.TriggerSchedule {
		if timeout != 0 {
			return rpc.AutomationActionInput{}, cmdutil.NewUsageError("--timeout is not for a delegated prompt")
		}
		return rpc.AutomationActionInput{Kind: automationsvc.ActionDelegate, Delegate: &rpc.AutomationDelegate{
			AgentKind: values["agent"], Prompt: values["prompt"], Model: model, SourceBranch: values["source-branch"],
		}}, nil
	}
	if values["source-branch"] != "" {
		return rpc.AutomationActionInput{}, cmdutil.NewUsageError("--source-branch needs --delegate")
	}
	return rpc.AutomationActionInput{Kind: automationsvc.ActionAgentRun, AgentRun: &rpc.AutomationAgentRun{
		AgentKind: values["agent"], Prompt: values["prompt"], Model: model, TimeoutSeconds: timeout,
	}}, nil
}
