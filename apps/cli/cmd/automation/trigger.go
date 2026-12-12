package automation

import (
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	automationsvc "yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

// registerFilterFlags adds the flags that narrow a webhook or GitHub trigger.
func registerFilterFlags(command *cobra.Command) {
	flags := command.Flags()
	flags.StringArray("webhook", nil, "webhook: id of a webhook, the last part of its URL (repeatable)")
	flags.StringArray("event-type", nil, "webhook: a \"type\" in the JSON body (repeatable)")
	flags.StringArray("label", nil, "GitHub: a label of the pull request or issue (repeatable)")
	flags.StringArray("branch", nil, "github.ci.failed: the branch the run failed on (repeatable)")
	flags.StringArray("sender", nil, "GitHub: a user who causes the event (repeatable)")
}

// setFilters sets the filters whose flags the user gave, and reports whether
// there was one. An empty value clears a filter.
func setFilters(command *cobra.Command, filters *rpc.AutomationTriggerFilters) (bool, error) {
	isSet := false
	for flag, target := range map[string]*[]string{
		"webhook": &filters.HookIDs, "event-type": &filters.EventTypes,
		"label": &filters.Labels, "branch": &filters.Branches, "sender": &filters.Senders,
	} {
		if !command.Flags().Changed(flag) {
			continue
		}
		values, err := cmdutil.FlagStringArray(command, flag)
		if err != nil {
			return false, err
		}
		*target, isSet = cmdutil.NonEmptyValues(values), true
	}
	return isSet, nil
}

// triggerOf builds a new automation's trigger. The kind is "schedule",
// "webhook" or a GitHub event type such as "github.pr.opened".
func triggerOf(
	kind string, schedule rpc.AutomationSchedule, filters *rpc.AutomationTriggerFilters,
) (rpc.AutomationTriggerInput, error) {
	isSchedule := kind == "" || kind == automationsvc.TriggerSchedule
	switch {
	case isSchedule && filters != nil:
		return rpc.AutomationTriggerInput{}, cmdutil.NewUsageError(
			"a schedule has no filters; pass --trigger webhook or a GitHub event such as --trigger github.pr.opened")
	case isSchedule && schedule.CronExpression == "":
		return rpc.AutomationTriggerInput{}, cmdutil.NewUsageError("--cron is required")
	case isSchedule:
		if schedule.Timezone == "" {
			schedule.Timezone = automationsvc.LocalTimezone()
		}
		return rpc.AutomationTriggerInput{Source: automationsvc.TriggerSchedule, Schedule: &schedule}, nil
	case schedule != (rpc.AutomationSchedule{}):
		return rpc.AutomationTriggerInput{}, cmdutil.NewUsageError(
			"--cron, --timezone and --catch-up are for a schedule, not for --trigger %s", kind)
	case kind == automationsvc.TriggerWebhook:
		return rpc.AutomationTriggerInput{Source: kind, Filters: filters}, nil
	case strings.HasPrefix(kind, automationsvc.TriggerGitHub+"."):
		// The daemon knows the event types and refuses any other.
		return rpc.AutomationTriggerInput{Source: automationsvc.TriggerGitHub, Type: kind, Filters: filters}, nil
	}
	return rpc.AutomationTriggerInput{}, cmdutil.NewUsageError(
		"--trigger must be schedule, webhook or a GitHub event such as github.pr.opened, not %q", kind)
}
