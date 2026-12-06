package app

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	agentcmd "yishan/apps/cli/internal/agent/command"
	agentkind "yishan/apps/cli/internal/agent/kind"
	agentrun "yishan/apps/cli/internal/agent/run"
	eventbus "yishan/apps/cli/internal/events"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/scheduledjob"
)

// scheduledTitlePrefix starts the name of a scheduled run's session.
const scheduledTitlePrefix = "Scheduled: "

// newScheduledJobs composes the scheduler. It is built before the Yishan agent,
// whose scheduled job tools use its service, and started by
// startScheduledJobs once the agent is.
func newScheduledJobs(cfg Config, in infra, st stores, svc *services) (*scheduledjob.Runtime, error) {
	agents := scheduledAgents{
		// The job's timeout reaches the runner as ctx's deadline.
		cli: agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Scheduled: true},
		st:  st, nodeID: cfg.NodeID, native: func() *nativeagentsvc.Service { return svc.NativeAgent },
	}
	jobs, err := scheduledjob.NewRuntime(scheduledjob.Deps{
		Store: st.Jobs, NodeID: cfg.NodeID,
		ProjectExists: func(ctx context.Context, projectID string) (bool, error) {
			_, ok, err := svc.Projects.Project(ctx, projectID)
			return ok, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := st.Workspaces.Primary(ctx, projectID, cfg.NodeID)
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent: agents.run, Changed: publishJobChange(in.Events),
	})
	if err != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", err)
	}
	return jobs, nil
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

// startScheduledJobs registers the scheduler after the Yishan agent, so it
// stops first: a run in a Yishan session ends before the agent shuts down.
func startScheduledJobs(jobs *scheduledjob.Runtime, lc *lifecycle) {
	lc.OnStart("scheduled jobs", jobs.Start)
	lc.OnStop(jobs.Close)
}

// scheduledAgents runs a scheduled job's agent: the Yishan agent in a session
// of the daemon's own, any other as a CLI process.
type scheduledAgents struct {
	cli    agentrun.Runner
	st     stores
	nodeID string
	// native is the Yishan agent's service, composed after the scheduler;
	// nil while the agent is off.
	native func() *nativeagentsvc.Service
}

func (a scheduledAgents) run(ctx context.Context, req scheduledjob.AgentRequest) (scheduledjob.AgentRun, error) {
	if req.AgentKind != agentkind.Yishan {
		return a.runCLI(ctx, req)
	}
	var native *nativeagentsvc.Service
	if a.native != nil {
		native = a.native()
	}
	if native == nil {
		return scheduledjob.AgentRun{}, scheduledjob.ErrAgentUnavailable
	}
	primary, found, err := a.st.Workspaces.Primary(ctx, req.ProjectID, a.nodeID)
	if err != nil {
		return scheduledjob.AgentRun{}, fmt.Errorf("find the project's primary workspace: %w", err)
	}
	if !found {
		return scheduledjob.AgentRun{}, fmt.Errorf("project %s has no primary workspace here", req.ProjectID)
	}
	result, err := native.RunScheduled(ctx, nativeagentsvc.ScheduledRun{
		SessionID: uuid.NewString(), WorkspaceID: primary.ID, CWD: primary.LocalPath,
		Title: scheduledTitlePrefix + req.JobName, Prompt: req.Prompt, Model: req.Model,
	})
	return scheduledjob.AgentRun{Output: result.Reply, SessionID: result.SessionID}, err
}

// runCLI runs a CLI agent in the project's directory. Claude Code keeps its
// session under an id given here, so a run can be resumed even when it failed.
func (a scheduledAgents) runCLI(ctx context.Context, req scheduledjob.AgentRequest) (scheduledjob.AgentRun, error) {
	command := agentcmd.Request{AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model}
	if req.AgentKind == agentkind.Claude {
		command.SessionID = uuid.NewString()
	}
	output, err := a.cli.Run(ctx, command, req.ProjectPath)
	return scheduledjob.AgentRun{Output: output, SessionID: command.SessionID}, err
}
