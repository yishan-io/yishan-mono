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
	flags.String("prompt", "", "prompt each run sends to a new agent session; may use {{event.occurredAt}}")
	flags.String("agent", "", "agent: ys (default) or claude")
	flags.String("model", "", "model as provider/id (update: empty goes back to the default)")
	flags.Int("timeout", 0, "seconds one run may take (default 300)")
}

func (r *runner) newCreateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "create",
		Short: "Create an automation that runs an agent prompt on a schedule",
		Example: `  yishan automation create --name "Weekly deps" --cron "0 9 * * MON" \
    --prompt "Check for dependency updates and report them."`,
		Args: cobra.NoArgs,
		RunE: r.runCreate,
	}
	command.Flags().String("project-id", "", "project ID (defaults to YISHAN_PROJECT_ID)")
	registerFieldFlags(command)
	return command
}

func (r *runner) runCreate(command *cobra.Command, _ []string) error {
	values, err := cmdutil.FlagStrings(command, "project-id", "name", "cron", "timezone", "catch-up", "prompt",
		"agent", "model")
	if err != nil {
		return err
	}
	timeout, err := command.Flags().GetInt("timeout")
	if err != nil {
		return err
	}
	req, err := createParams(values, timeout)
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

func createParams(values map[string]string, timeout int) (rpc.AutomationCreateParams, error) {
	projectID := values["project-id"]
	if projectID == "" {
		projectID = strings.TrimSpace(os.Getenv(cmdutil.ProjectIDEnvKey))
	}
	for _, required := range []string{"name", "cron", "prompt"} {
		if values[required] == "" {
			return rpc.AutomationCreateParams{}, cmdutil.NewUsageError("--%s is required", required)
		}
	}
	if projectID == "" {
		return rpc.AutomationCreateParams{}, cmdutil.NewUsageError("pass --project-id or set YISHAN_PROJECT_ID")
	}
	timezone := values["timezone"]
	if timezone == "" {
		timezone = automationsvc.LocalTimezone()
	}
	agent := &rpc.AutomationAgentRun{AgentKind: values["agent"], Prompt: values["prompt"], TimeoutSeconds: timeout}
	if values["model"] != "" {
		agent.Model = new(values["model"])
	}
	return rpc.AutomationCreateParams{
		ProjectID: projectID, Name: values["name"],
		Trigger: rpc.AutomationTriggerInput{Source: automationsvc.TriggerSchedule, Schedule: &rpc.AutomationSchedule{
			CronExpression: values["cron"], Timezone: timezone, CatchUp: values["catch-up"],
		}},
		Action: rpc.AutomationActionInput{Kind: automationsvc.ActionAgentRun, AgentRun: agent},
	}, nil
}

func (r *runner) newUpdateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "update <id>",
		Short:   "Change an automation; only the flags given change",
		Example: `  yishan automation update <id> --cron "0 8 * * *" --model ""`,
		Args:    cobra.ExactArgs(1),
		RunE:    r.runUpdate,
	}
	registerFieldFlags(command)
	return command
}

func (r *runner) runUpdate(command *cobra.Command, args []string) error {
	req, err := updateParams(command, args[0])
	if err != nil {
		return err
	}
	return r.withBackend(func(ctx context.Context, backend backend) error {
		updated, err := backend.Update(ctx, req)
		if err != nil {
			return err
		}
		return output.PrintAny(updated)
	})
}

// updateParams sets the fields of the flags the user gave.
func updateParams(command *cobra.Command, automationID string) (rpc.AutomationUpdateParams, error) {
	count := 0
	changed := func(name string) *string {
		if !command.Flags().Changed(name) {
			return nil
		}
		count++
		value, _ := cmdutil.FlagString(command, name)
		return &value
	}
	schedule := rpc.AutomationSchedulePatch{
		CronExpression: changed("cron"), Timezone: changed("timezone"), CatchUp: changed("catch-up"),
	}
	scheduled := count > 0
	agent := rpc.AutomationAgentRunPatch{AgentKind: changed("agent"), Prompt: changed("prompt")}
	if model := changed("model"); model != nil {
		agent.Model = rpc.OptionalNullable{Set: true, Value: model}
	}
	if command.Flags().Changed("timeout") {
		count++
		timeout, _ := command.Flags().GetInt("timeout")
		agent.TimeoutSeconds = &timeout
	}
	req := rpc.AutomationUpdateParams{AutomationID: automationID, Name: changed("name")}
	// Only the settings given: an automation started by a webhook has no
	// schedule, and one that delegates has no agent run.
	if scheduled {
		req.Trigger = &rpc.AutomationTriggerPatch{Schedule: &schedule}
	}
	if agent != (rpc.AutomationAgentRunPatch{}) {
		req.Action = &rpc.AutomationActionPatch{AgentRun: &agent}
	}
	if count == 0 {
		return req, cmdutil.NewUsageError("nothing to change; pass the flags of the fields to change")
	}
	return req, nil
}
