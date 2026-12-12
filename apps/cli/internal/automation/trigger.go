package automation

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/schedule"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

const (
	maxFilterValues      = 20
	maxFilterValueLength = webhook.MaxEventTypeLength
	// maxRefLength is for the names of repositories and branches.
	maxRefLength = 255
)

func normalizeTrigger(trigger Trigger) (Trigger, error) {
	next, err := normalizeSource(trigger)
	if err == nil && trigger.Type != "" && trigger.Type != next.Type {
		return trigger, fmt.Errorf("a %q trigger has the type %q, not %q", trigger.Source, next.Type, trigger.Type)
	}
	return next, err
}

func normalizeSource(trigger Trigger) (Trigger, error) {
	switch trigger.Source {
	case TriggerSchedule:
		if trigger.Schedule == nil {
			return trigger, fmt.Errorf("a %q trigger needs trigger.schedule", TriggerSchedule)
		}
		next, err := normalizeSchedule(*trigger.Schedule)
		return Trigger{Source: TriggerSchedule, Type: eventhub.TypeScheduleDue, Schedule: &next}, err
	case TriggerWebhook:
		filters, err := normalizeHookFilters(trigger.Filters)
		return Trigger{Source: TriggerWebhook, Type: webhook.Type, Filters: filters}, err
	case TriggerGitHub:
		if !isTriggerType(TriggerGitHub, trigger.Type) {
			return trigger, fmt.Errorf("a %q trigger needs a trigger.type from automation.triggerTypes", TriggerGitHub)
		}
		filters, err := normalizeGitHubFilters(trigger.Type, trigger.Filters)
		return Trigger{Source: TriggerGitHub, Type: trigger.Type, Filters: filters}, err
	}
	return trigger, fmt.Errorf("trigger.source must be %q, %q or %q", TriggerSchedule, TriggerWebhook, TriggerGitHub)
}

func isTriggerType(source, eventType string) bool {
	return slices.ContainsFunc(triggerTypes, func(known TriggerType) bool {
		return known.Source == source && known.Type == eventType
	})
}

// normalizeHookFilters drops repeated values and requires at least one webhook.
func normalizeHookFilters(in *rpc.AutomationTriggerFilters) (*rpc.AutomationTriggerFilters, error) {
	if in == nil || len(in.HookIDs) == 0 {
		return nil, fmt.Errorf("a %q trigger needs trigger.filters.hookIds", TriggerWebhook)
	}
	if len(in.Repos)+len(in.Labels)+len(in.Branches)+len(in.Senders) > 0 {
		return nil, fmt.Errorf("a %q trigger takes only the filters hookIds and eventTypes", TriggerWebhook)
	}
	ids, err := filterValues("hookIds", in.HookIDs, maxFilterValueLength)
	if err != nil {
		return nil, err
	}
	types, err := filterValues("eventTypes", in.EventTypes, maxFilterValueLength)
	if err != nil {
		return nil, err
	}
	return &rpc.AutomationTriggerFilters{HookIDs: ids, EventTypes: types}, nil
}

// normalizeGitHubFilters drops repeated values and refuses the filters that
// events of this type can never pass.
func normalizeGitHubFilters(
	eventType string, in *rpc.AutomationTriggerFilters,
) (*rpc.AutomationTriggerFilters, error) {
	if in == nil {
		in = &rpc.AutomationTriggerFilters{}
	}
	switch {
	case len(in.HookIDs)+len(in.EventTypes) > 0:
		return nil, fmt.Errorf("a %q trigger has no filters hookIds or eventTypes", TriggerGitHub)
	case len(in.Labels) > 0 && !github.HasLabels(eventType):
		return nil, fmt.Errorf("%s events have no labels to filter", eventType)
	case len(in.Branches) > 0 && !github.HasBranches(eventType):
		return nil, fmt.Errorf("%s events cannot be filtered by branch", eventType)
	}
	var next rpc.AutomationTriggerFilters
	for _, filter := range []struct {
		name      string
		in        []string
		out       *[]string
		maxLength int
	}{
		{"repos", in.Repos, &next.Repos, maxRefLength},
		{"labels", in.Labels, &next.Labels, maxFilterValueLength},
		{"branches", in.Branches, &next.Branches, maxRefLength},
		{"senders", in.Senders, &next.Senders, maxFilterValueLength},
	} {
		values, err := filterValues(filter.name, filter.in, filter.maxLength)
		if err != nil {
			return nil, err
		}
		*filter.out = values
	}
	return &next, nil
}

// filterValues trims the values of one filter, drops repeated ones and checks
// their number and length.
func filterValues(name string, in []string, maxLength int) ([]string, error) {
	values := make([]string, 0, len(in))
	for _, value := range in {
		value = strings.TrimSpace(value)
		if value == "" {
			return nil, fmt.Errorf("trigger.filters.%s must not contain an empty value", name)
		}
		if err := checkLength("trigger.filters."+name, value, maxLength); err != nil {
			return nil, err
		}
		if !slices.Contains(values, value) {
			values = append(values, value)
		}
	}
	if len(values) > maxFilterValues {
		return nil, fmt.Errorf("trigger.filters.%s takes at most %d values", name, maxFilterValues)
	}
	return values, nil
}

func normalizeSchedule(in Schedule) (Schedule, error) {
	in.CronExpression, in.Timezone = strings.TrimSpace(in.CronExpression), strings.TrimSpace(in.Timezone)
	if in.Timezone == "" {
		in.Timezone = "UTC"
	}
	if in.CatchUp == "" {
		in.CatchUp = schedule.CatchUpNone
	}
	if err := checkLength("cronExpression", in.CronExpression, maxCronLength); err != nil {
		return in, err
	}
	if err := checkLength("timezone", in.Timezone, maxTimezoneLength); err != nil {
		return in, err
	}
	if in.CatchUp != schedule.CatchUpNone && in.CatchUp != schedule.CatchUpLatest {
		return in, fmt.Errorf("catchUp must be %q or %q", schedule.CatchUpNone, schedule.CatchUpLatest)
	}
	_, err := schedule.NextRunAt(in.CronExpression, in.Timezone, time.Now())
	return in, err
}

// requireTrigger checks what a trigger names outside itself: its webhooks, or
// the project's repository on GitHub.
func (s *Service) requireTrigger(ctx context.Context, projectID string, trigger Trigger) error {
	switch trigger.Source {
	case TriggerWebhook:
		return s.requireHooks(ctx, trigger.Filters.HookIDs)
	case TriggerGitHub:
		return s.requireRepo(ctx, projectID, trigger.Filters.Repos)
	}
	return nil
}

// requireHooks checks that the webhooks a trigger names exist.
func (s *Service) requireHooks(ctx context.Context, hookIDs []string) error {
	for _, id := range hookIDs {
		found := false
		if s.deps.HookExists != nil {
			var err error
			if found, err = s.deps.HookExists(ctx, id); err != nil {
				return err
			}
		}
		if !found {
			return invalidParams("webhook not found: " + id)
		}
	}
	return nil
}

// requireRepo checks that the project's repository is on GitHub and, when the
// trigger names repositories, is one of them: no other can match.
func (s *Service) requireRepo(ctx context.Context, projectID string, repos []string) error {
	repo, err := s.gitHubRepo(ctx, projectID)
	if err != nil {
		return err
	}
	if repo == "" {
		return invalidParams("a \"github\" trigger needs a project whose repository is on github.com")
	}
	if len(repos) > 0 && !slices.ContainsFunc(repos, func(name string) bool { return strings.EqualFold(name, repo) }) {
		return invalidParams("trigger.filters.repos must name the project's repository, " + repo)
	}
	return nil
}

// gitHubRepo is a project's repository on GitHub ("owner/name"), or "".
func (s *Service) gitHubRepo(ctx context.Context, projectID string) (string, error) {
	if s.deps.GitHubRepo == nil {
		return "", nil
	}
	return s.deps.GitHubRepo(ctx, projectID)
}
