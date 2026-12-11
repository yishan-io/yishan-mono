package app

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	agentcmd "yishan/apps/cli/internal/agent/command"
	agentkind "yishan/apps/cli/internal/agent/kind"
	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/eventhub/agentaction"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// scheduledTitlePrefix starts the name of an automation run's session.
const scheduledTitlePrefix = "Automation: "

// scheduledAgents runs the agent of an agent_run rule (a scheduled job): the
// Yishan agent in a session of the daemon's own, any other as a CLI process.
type scheduledAgents struct {
	cli    agentrun.Runner
	st     stores
	nodeID string
	// native is the Yishan agent's service, composed after the event hub;
	// nil while the agent is off.
	native func() *nativeagentsvc.Service
}

func (a scheduledAgents) run(ctx context.Context, req agentaction.Request) (agentaction.Output, error) {
	if req.AgentKind != agentkind.Yishan {
		return a.runCLI(ctx, req)
	}
	var native *nativeagentsvc.Service
	if a.native != nil {
		native = a.native()
	}
	if native == nil {
		return agentaction.Output{}, agentaction.ErrUnavailable
	}
	target, found, err := a.st.Workspaces.Primary(ctx, req.ProjectID, a.nodeID)
	if err != nil {
		return agentaction.Output{}, fmt.Errorf("find the job's workspace: %w", err)
	}
	if !found {
		return agentaction.Output{}, fmt.Errorf("project %s has no primary workspace here", req.ProjectID)
	}
	result, err := native.RunScheduled(ctx, nativeagentsvc.ScheduledRun{
		SessionID: uuid.NewString(), WorkspaceID: target.ID, CWD: target.LocalPath,
		Title: scheduledTitlePrefix + req.Name, Prompt: req.Prompt, Model: req.Model,
	})
	return agentaction.Output{Output: result.Reply, SessionID: result.SessionID}, err
}

// runCLI runs a CLI agent in the job's directory. Claude Code keeps its
// session under an id given here, so a run can be resumed even when it failed.
func (a scheduledAgents) runCLI(ctx context.Context, req agentaction.Request) (agentaction.Output, error) {
	command := agentcmd.Request{AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model}
	if req.AgentKind == agentkind.Claude {
		command.SessionID = uuid.NewString()
	}
	output, err := a.cli.Run(ctx, command, req.ProjectPath)
	return agentaction.Output{Output: output, SessionID: command.SessionID}, err
}
