package app

import (
	"context"
	"fmt"

	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/agentaction"
	"yishan/apps/cli/internal/eventhub/schedule"
	eventbus "yishan/apps/cli/internal/events"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/scheduledjob"
)

// localHub is the local event hub and its sources for one daemon lifetime.
type localHub struct {
	hub      *eventhub.Hub
	schedule *schedule.Source
}

// newEventHub composes the event hub, its schedule source and the
// scheduled job service on top. It is built before the Yishan agent, whose
// scheduled job tools use the service, and started by startEventHub once
// the agent is.
func newEventHub(cfg Config, in infra, st stores, svc *services) (localHub, *scheduledjob.Service, error) {
	agents := scheduledAgents{
		// The rule's timeout reaches the runner as ctx's deadline.
		cli: agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Scheduled: true},
		st:  st, nodeID: cfg.NodeID, native: func() *nativeagentsvc.Service { return svc.NativeAgent },
	}
	changed := publishJobChange(in.Events)
	hub := eventhub.New(eventhub.Deps{
		Store: st.Hub, NodeID: cfg.NodeID,
		Actions: map[string]eventhub.Action{agentaction.Kind: agentaction.New(agentaction.Deps{
			ProjectPath: primaryPath(st, cfg.NodeID), RunAgent: agents.run,
		})},
		Changed: func(ruleID string) {
			if changed != nil {
				changed(ruleID, scheduledjob.ChangeRun)
			}
		},
	})
	source, err := schedule.New(schedule.Deps{Store: st.Hub, Ingest: hub.Ingest, NodeID: cfg.NodeID})
	if err != nil {
		return localHub{}, nil, fmt.Errorf("compose the schedule source: %w", err)
	}
	jobs := scheduledjob.NewService(scheduledjob.Deps{
		Store: st.Hub, NodeID: cfg.NodeID, Ingest: hub.Ingest, ScheduleChanged: source.Refresh, Changed: changed,
		ProjectExists: func(ctx context.Context, projectID string) (bool, error) {
			_, ok, err := svc.Projects.Project(ctx, projectID)
			return ok, err
		},
	})
	return localHub{hub: hub, schedule: source}, jobs, nil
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

// publishJobChange tells the desktop that a job or its runs changed; nil
// without an event hub.
func publishJobChange(events *eventbus.Hub) func(jobID, change string) {
	if events == nil {
		return nil
	}
	return func(jobID, change string) {
		events.Publish(eventbus.Event{
			Topic: eventbus.TopicScheduledJobChanged, Payload: map[string]any{"jobId": jobID, "change": change},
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
