package automation

import (
	"context"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

func (r *runner) newUpdateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "update <id>",
		Short: "Change an automation; only the flags given change",
		Example: `  yishan automation update <id> --cron "0 8 * * *" --model ""
  yishan automation update <id> --label bug --label urgent`,
		Args: cobra.ExactArgs(1),
		RunE: r.runUpdate,
	}
	registerFieldFlags(command)
	return command
}

func (r *runner) runUpdate(command *cobra.Command, args []string) error {
	return r.withBackend(func(ctx context.Context, backend backend) error {
		// The daemon takes filters and delegate settings as a whole, so the
		// flags change the saved ones.
		saved, err := backend.Get(ctx, rpc.AutomationRefParams{AutomationID: args[0]})
		if err != nil {
			return err
		}
		req, err := updateParams(command, saved)
		if err != nil {
			return err
		}
		if req.Name == nil && req.Trigger == nil && req.Action == nil {
			return cmdutil.NewUsageError("nothing to change; pass the flags of the fields to change")
		}
		updated, err := backend.Update(ctx, req)
		if err != nil {
			return err
		}
		return output.PrintAny(updated)
	})
}

// updateParams sets the fields of the flags the user gave.
func updateParams(command *cobra.Command, saved automationsvc.Automation) (rpc.AutomationUpdateParams, error) {
	trigger, err := triggerPatchOf(command, saved.Trigger)
	if err != nil {
		return rpc.AutomationUpdateParams{}, err
	}
	var action *rpc.AutomationActionPatch
	if delegate := saved.Action.Delegate; delegate != nil {
		action, err = delegatePatchOf(command, *delegate)
	} else {
		action, err = agentPatchOf(command)
	}
	return rpc.AutomationUpdateParams{
		AutomationID: saved.ID, Name: changedFlag(command, "name"), Trigger: trigger, Action: action,
	}, err
}

// changedFlag is the value of a string flag the user gave, or nil.
func changedFlag(command *cobra.Command, name string) *string {
	if !command.Flags().Changed(name) {
		return nil
	}
	value, _ := cmdutil.FlagString(command, name)
	return &value
}

func triggerPatchOf(command *cobra.Command, saved automationsvc.Trigger) (*rpc.AutomationTriggerPatch, error) {
	var patch rpc.AutomationTriggerPatch
	schedule := rpc.AutomationSchedulePatch{
		CronExpression: changedFlag(command, "cron"), Timezone: changedFlag(command, "timezone"),
		CatchUp: changedFlag(command, "catch-up"),
	}
	if schedule != (rpc.AutomationSchedulePatch{}) {
		patch.Schedule = &schedule
	}
	var filters rpc.AutomationTriggerFilters
	if saved.Filters != nil {
		filters = *saved.Filters
	}
	isSet, err := setFilters(command, &filters)
	if err != nil {
		return nil, err
	}
	if isSet {
		patch.Filters = &filters
	}
	if patch == (rpc.AutomationTriggerPatch{}) {
		return nil, nil
	}
	return &patch, nil
}

func delegatePatchOf(
	command *cobra.Command, delegate rpc.AutomationDelegate,
) (*rpc.AutomationActionPatch, error) {
	if command.Flags().Changed("timeout") {
		return nil, cmdutil.NewUsageError("--timeout is not for a delegated prompt")
	}
	isSet := false
	for flag, target := range map[string]*string{
		"agent": &delegate.AgentKind, "prompt": &delegate.Prompt, "source-branch": &delegate.SourceBranch,
	} {
		if value := changedFlag(command, flag); value != nil {
			*target, isSet = *value, true
		}
	}
	if model := changedFlag(command, "model"); model != nil {
		delegate.Model, isSet = model, true
	}
	if !isSet {
		return nil, nil
	}
	return &rpc.AutomationActionPatch{Delegate: &delegate}, nil
}

func agentPatchOf(command *cobra.Command) (*rpc.AutomationActionPatch, error) {
	if command.Flags().Changed("source-branch") {
		return nil, cmdutil.NewUsageError("--source-branch is for a delegated prompt only")
	}
	agent := rpc.AutomationAgentRunPatch{
		AgentKind: changedFlag(command, "agent"), Prompt: changedFlag(command, "prompt"),
	}
	if model := changedFlag(command, "model"); model != nil {
		agent.Model = rpc.OptionalNullable{Set: true, Value: model}
	}
	if command.Flags().Changed("timeout") {
		timeout, err := command.Flags().GetInt("timeout")
		if err != nil {
			return nil, err
		}
		agent.TimeoutSeconds = &timeout
	}
	if agent == (rpc.AutomationAgentRunPatch{}) {
		return nil, nil
	}
	return &rpc.AutomationActionPatch{AgentRun: &agent}, nil
}
