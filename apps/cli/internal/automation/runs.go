package automation

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
)

const (
	defaultListLimit = 20
	maxListLimit     = 100
)

// ListRuns returns an automation's recent runs, newest first, with the
// event of each and the runs a policy skipped.
func (s *Service) ListRuns(ctx context.Context, req rpc.AutomationListRunsParams) ([]Run, error) {
	automation, _, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return nil, err
	}
	runs, err := s.deps.Store.ListRuns(ctx, automation.ID, listLimit(req.Limit))
	if err != nil {
		return nil, err
	}
	result := make([]Run, 0, len(runs))
	for _, run := range runs {
		result = append(result, runOf(run))
	}
	return result, nil
}

// RecentEvents returns the recent events of the automation's trigger that a
// test can replay: those its filters let through. Events addressed to one
// automation, such as schedule ticks, are not among them.
func (s *Service) RecentEvents(ctx context.Context, req rpc.AutomationListRunsParams) ([]Event, error) {
	automation, rule, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return nil, err
	}
	// Filtered here, so events of other webhooks do not take up the limit.
	events, err := s.deps.Store.RecentEvents(ctx, automation.Trigger.Source, automation.Trigger.Type, maxListLimit)
	if err != nil {
		return nil, err
	}
	limit := listLimit(req.Limit)
	result := make([]Event, 0, limit)
	for _, event := range events {
		if len(result) == limit {
			break
		}
		canStart, err := s.canStart(ctx, rule, event)
		if err != nil {
			return nil, err
		}
		if canStart {
			result = append(result, eventOf(event))
		}
	}
	return result, nil
}

// canStart reports whether the hub would let event start rule: its filters
// let the event through, and a GitHub event is of the project's repository.
func (s *Service) canStart(ctx context.Context, rule eventhub.Rule, event eventhub.Event) (bool, error) {
	if filter := Filters[event.Source]; filter != nil {
		if matched, err := filter(rule, event); err != nil || !matched {
			return false, nil // as in the hub, unreadable filters match nothing
		}
	}
	if event.Source != github.Source {
		return true, nil
	}
	repo, err := s.gitHubRepo(ctx, rule.ProjectID)
	if err != nil {
		return false, err
	}
	eventRepo, err := github.RepoOf(event)
	return err == nil && repo != "" && strings.EqualFold(eventRepo, repo), nil
}

// RunNow sends a manual event to the automation; the hub records the run
// and starts it in the background. Paused automations can still be run.
func (s *Service) RunNow(ctx context.Context, req rpc.AutomationRefParams) (RunNowResult, error) {
	automation, _, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return RunNowResult{}, err
	}
	return s.ingest(ctx, automation.ID, eventhub.Event{
		Source: eventhub.SourceManual, Type: eventhub.TypeManualRun, Subject: automation.ID,
	})
}

// Test replays a recent event of the automation's trigger to it alone. The
// copy is a test event (its own dedupe key, so the original's does not stop
// it) that keeps the original's type, subject and payload and names the
// original; like a manual run, it runs whatever the automation's status.
func (s *Service) Test(ctx context.Context, req rpc.AutomationTestParams) (RunNowResult, error) {
	automation, rule, err := s.stored(ctx, req.AutomationID)
	if err != nil {
		return RunNowResult{}, err
	}
	original, err := s.deps.Store.GetEvent(ctx, req.EventID)
	if err != nil {
		return RunNowResult{}, toRPCError(err, automation.ID)
	}
	canStart, err := s.canStart(ctx, rule, original)
	if err != nil {
		return RunNowResult{}, err
	}
	if original.RuleID != "" || original.Source != automation.Trigger.Source ||
		original.Type != automation.Trigger.Type || !canStart {
		return RunNowResult{}, invalidParams("event " + original.ID + " is not a recent event of this " +
			"automation's trigger; list them with automation.recentEvents")
	}
	payload, err := replayPayload(original.Payload, original.ID)
	if err != nil {
		return RunNowResult{}, err
	}
	return s.ingest(ctx, automation.ID, eventhub.Event{
		Source: eventhub.SourceTest, Type: original.Type, Subject: original.Subject, Payload: payload,
	})
}

// ingest sends event to the one automation it is addressed to, with a fresh
// dedupe key, and returns the run it started.
func (s *Service) ingest(ctx context.Context, automationID string, event eventhub.Event) (RunNowResult, error) {
	if s.deps.Ingest == nil {
		return RunNowResult{}, rpc.NewError(rpc.CodeServerError, "the automation runner is not available")
	}
	event.RuleID = automationID
	event.DedupeKey = event.Source + ":" + uuid.Must(uuid.NewV7()).String()
	event.OccurredAt = eventhub.FormatTime(s.now())
	ingested, err := s.deps.Ingest(ctx, event)
	if err != nil {
		return RunNowResult{}, err
	}
	if len(ingested.Runs) == 0 {
		return RunNowResult{}, toRPCError(ErrAutomationNotFound, automationID)
	}
	return RunNowResult{OK: true, Run: runOf(ingested.Runs[0])}, nil
}

func listLimit(limit int) int {
	if limit <= 0 {
		return defaultListLimit
	}
	return min(limit, maxListLimit)
}
