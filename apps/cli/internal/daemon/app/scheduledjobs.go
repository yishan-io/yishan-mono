package app

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	agentkind "yishan/apps/cli/internal/agent/kind"
	agentrun "yishan/apps/cli/internal/agent/run"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/scheduledjob"
)

// scheduledTitlePrefix starts the name of a scheduled run's session.
const scheduledTitlePrefix = "Scheduled: "

// newScheduledJobs composes the scheduler. It is built after the Yishan agent,
// so it stops first: a run in a Yishan session ends before the agent shuts down.
func newScheduledJobs(cfg Config, st stores, svc *services, lc *lifecycle) (*scheduledjob.Runtime, error) {
	agents := scheduledAgents{
		// The job's timeout reaches the runner as ctx's deadline.
		cli: agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Scheduled: true},
		st:  st, nodeID: cfg.NodeID, native: svc.NativeAgent,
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
		RunAgent: agents.run,
	})
	if err != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", err)
	}
	lc.OnStart("scheduled jobs", jobs.Start)
	lc.OnStop(jobs.Close)
	return jobs, nil
}

// scheduledAgents runs a scheduled job's agent: the Yishan agent in a session
// of the daemon's own, any other as a CLI process.
type scheduledAgents struct {
	cli    agentrun.Runner
	st     stores
	nodeID string
	native *nativeagentsvc.Service // nil while the Yishan agent is off
}

func (a scheduledAgents) run(ctx context.Context, req scheduledjob.AgentRequest) (scheduledjob.AgentRun, error) {
	if req.AgentKind != agentkind.Yishan {
		output, err := a.cli.Run(ctx, req.AgentKind, req.Model, req.Prompt, req.ProjectPath)
		return scheduledjob.AgentRun{Output: output}, err
	}
	if a.native == nil {
		return scheduledjob.AgentRun{}, scheduledjob.ErrAgentUnavailable
	}
	primary, found, err := a.st.Workspaces.Primary(ctx, req.ProjectID, a.nodeID)
	if err != nil {
		return scheduledjob.AgentRun{}, fmt.Errorf("find the project's primary workspace: %w", err)
	}
	if !found {
		return scheduledjob.AgentRun{}, fmt.Errorf("project %s has no primary workspace here", req.ProjectID)
	}
	result, err := a.native.RunScheduled(ctx, nativeagentsvc.ScheduledRun{
		SessionID: uuid.NewString(), WorkspaceID: primary.ID, CWD: primary.LocalPath,
		Title: scheduledTitlePrefix + req.JobName, Prompt: req.Prompt, Model: req.Model,
	})
	return scheduledjob.AgentRun{Output: result.Reply, SessionID: result.SessionID}, err
}
