package app

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	agentcmd "yishan/apps/cli/internal/agent/command"
	agentkind "yishan/apps/cli/internal/agent/kind"
	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/automation/actions/runagent"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/sandbox"
)

// scheduledTitlePrefix starts the name of an automation run's session.
const scheduledTitlePrefix = "Automation: "

// scheduledAgents runs the agent of an agent_run rule (a scheduled job): the
// Yishan agent in a session of the daemon's own, any other as a CLI process.
type scheduledAgents struct {
	cli agentrun.Runner
	// sandbox limits or records where Claude Code writes.
	sandbox *sandbox.Service
	st      stores
	nodeID  string
	// native is the Yishan agent's service, composed after the event hub;
	// nil while the agent is off.
	native func() *nativeagentsvc.Service
}

func (a scheduledAgents) run(ctx context.Context, req runagent.Request) (runagent.Output, error) {
	if req.AgentKind != agentkind.Yishan {
		return a.runCLI(ctx, req)
	}
	var native *nativeagentsvc.Service
	if a.native != nil {
		native = a.native()
	}
	if native == nil {
		return runagent.Output{}, runagent.ErrUnavailable
	}
	target, found, err := a.st.Workspaces.Primary(ctx, req.ProjectID, a.nodeID)
	if err != nil {
		return runagent.Output{}, fmt.Errorf("find the job's workspace: %w", err)
	}
	if !found {
		return runagent.Output{}, fmt.Errorf("project %s has no primary workspace here", req.ProjectID)
	}
	result, err := native.RunScheduled(ctx, nativeagentsvc.ScheduledRun{
		SessionID: uuid.NewString(), WorkspaceID: target.ID, CWD: target.LocalPath,
		Automation: req.Name, Title: scheduledTitlePrefix + req.Name, Prompt: req.Prompt, Model: req.Model,
	})
	return runagent.Output{Output: result.Reply, SessionID: result.SessionID}, err
}

// runCLI runs a CLI agent in the job's directory. Claude Code keeps its
// session under an id given here, so a run can be resumed even when it failed.
func (a scheduledAgents) runCLI(ctx context.Context, req runagent.Request) (runagent.Output, error) {
	runner := a.cli
	command := agentcmd.Request{AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model}
	if req.AgentKind == agentkind.Claude {
		command.SessionID = uuid.NewString()
		runner.Prepare = a.prepareClaude(req, command.SessionID)
	}
	output, err := runner.Run(ctx, command, req.ProjectPath)
	return runagent.Output{Output: output, SessionID: command.SessionID}, err
}

// prepareClaude runs a job's Claude Code in the sandbox the user chose.
func (a scheduledAgents) prepareClaude(
	req runagent.Request, sessionID string,
) func(context.Context, agentcmd.Resolved, string) (sandbox.Command, error) {
	return func(ctx context.Context, cmd agentcmd.Resolved, workDir string) (sandbox.Command, error) {
		owner := sandbox.Owner{
			Kind: sandbox.OwnerRun, SessionID: sessionID, ProjectID: req.ProjectID, Title: req.Name,
		}
		sandboxed := claudeSandbox{service: a.sandbox, owner: owner, workspacePath: workDir, env: cmd.Env}
		return sandboxed.prepare(ctx, cmd.ResolvedBinary, cmd.Args)
	}
}
