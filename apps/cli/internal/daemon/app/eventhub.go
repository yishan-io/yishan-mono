package app

import (
	"context"
	"fmt"

	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/automation/actions/delegation"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/automation/sources/schedule"
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/eventhub"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// localHub is the local event hub and its sources for one daemon lifetime.
type localHub struct {
	hub      *eventhub.Hub
	schedule *schedule.Source
}

// newEventHub composes the event hub, its sources and, on top, the
// automation, webhook and GitHub services. It is built before the Yishan agent, whose
// automation tools use the service, and started by startEventHub once the
// agent is.
func newEventHub(cfg Config, in infra, st stores, svc *services) (localHub, error) {
	agents := scheduledAgents{
		// The rule's timeout reaches the runner as ctx's deadline.
		cli:     agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Scheduled: true},
		sandbox: svc.Sandbox,
		st:      st, nodeID: cfg.NodeID, native: func() *nativeagentsvc.Service { return svc.NativeAgent },
	}
	changed := publishAutomationChange(in.Events)
	hub := eventhub.New(eventhub.Deps{
		Store: st.Hub, NodeID: cfg.NodeID, Filters: automation.Filters,
		Actions: hubActions(in, svc, runagent.New(runagent.Deps{
			ProjectPath: primaryPath(st, cfg.NodeID), RunAgent: agents.run,
		})),
		Changed: func(ruleID string) {
			if changed != nil {
				changed(ruleID, automation.ChangeRun)
			}
		},
	})
	source, err := schedule.New(schedule.Deps{Store: st.Hub, Ingest: hub.Ingest, NodeID: cfg.NodeID})
	if err != nil {
		return localHub{}, fmt.Errorf("compose the schedule source: %w", err)
	}
	secrets := newHookSecrets(cfg)
	svc.Webhooks = newWebhooks(secrets, st, hub)
	svc.GitHub = newGitHubSource(secrets, in, st, svc.Projects, hub)
	svc.Automations = automation.NewService(automation.Deps{
		Store: st.Hub, NodeID: cfg.NodeID, Ingest: hub.Ingest, ScheduleChanged: source.Refresh, Changed: changed,
		HookExists: svc.Webhooks.Exists,
		ProjectExists: func(ctx context.Context, projectID string) (bool, error) {
			_, ok, err := svc.Projects.Project(ctx, projectID)
			return ok, err
		},
		GitHubRepo: func(ctx context.Context, projectID string) (string, error) {
			project, _, err := svc.Projects.Project(ctx, projectID)
			return gitHubRepoOf(project), err
		},
	})
	return localHub{hub: hub, schedule: source}, nil
}

// hubActions are the actions automations can take.
func hubActions(in infra, svc *services, agentRun eventhub.Action) map[string]eventhub.Action {
	workspaces := delegateWorkspaces{workspaces: svc.Workspaces, events: in.Events}
	return map[string]eventhub.Action{
		runagent.Kind:   agentRun,
		delegation.Kind: delegation.New(delegation.Deps{Create: workspaces.create}),
	}
}

// primaryPath returns a project's primary checkout on this node, or "".
func primaryPath(st stores, nodeID string) func(ctx context.Context, projectID string) string {
	return func(ctx context.Context, projectID string) string {
		target, found, err := st.Workspaces.Primary(ctx, projectID, nodeID)
		if err != nil || !found {
			return ""
		}
		return target.LocalPath
	}
}

// publishAutomationChange tells the desktop that an automation or its runs
// changed; nil without an event hub.
func publishAutomationChange(events *eventbus.Bus) func(automationID, change string) {
	if events == nil {
		return nil
	}
	return func(automationID, change string) {
		events.Publish(eventbus.Event{
			Topic:   eventbus.TopicAutomationChanged,
			Payload: map[string]any{"automationId": automationID, "change": change},
		})
	}
}

// startEventHub registers the hub after the Yishan agent, so it stops
// first: a run in a Yishan session ends before the agent shuts down. The
// schedule source starts after the hub has recovered unfinished runs, and
// stops before the hub waits for its runs.
func startEventHub(local localHub, lc *lifecycle) {
	lc.OnStart("event hub", local.hub.Start)
	lc.OnStop(local.hub.Close)
	lc.OnStart("schedule source", local.schedule.Start)
	lc.OnStop(local.schedule.Close)
}
