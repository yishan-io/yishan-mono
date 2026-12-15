package service

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/rpc"
)

// claudeChildUnsupported are the calls a Claude sub-agent's view does not
// serve: it is read-only, as Claude Code starts and ends its sub-agents itself.
var claudeChildUnsupported = []string{
	MethodAgentSessionPrompt, MethodAgentSessionAbort, MethodAgentSessionCompact, MethodAgentSessionSetModel,
	MethodAgentSessionSetThinkingLevel, MethodAgentSessionRename, MethodAgentSessionStartSubagent,
	MethodAgentSessionContinueSubagent, sidequestion.MethodAsk,
}

// claudeSubagentRuns lists a Claude session's sub-agents as runs.
func claudeSubagentRuns(claude *claudestream.Session) ([]SubagentRun, error) {
	runs, err := claude.Subagents()
	if err != nil {
		return nil, claudeRPCError(err)
	}
	out := make([]SubagentRun, 0, len(runs))
	for _, run := range runs {
		out = append(out, toClaudeSubagentRun(run))
	}
	return out, nil
}

func toClaudeSubagentRun(run claudestream.Subagent) SubagentRun {
	wire := SubagentRun{
		RunID: run.ID, ChildSessionID: run.ID, Role: run.Role, Prompt: run.Prompt, Background: true,
		ToolCallID: run.ToolCallID, Status: run.Status, Summary: run.Summary,
		StartedAt: run.StartedAt, FinishedAt: run.FinishedAt,
	}
	if run.TotalTokens > 0 {
		wire.Usage = &Usage{TotalTokens: run.TotalTokens}
	}
	return wire
}

// claudeBackgroundCommands lists a Claude session's background commands.
func claudeBackgroundCommands(claude *claudestream.Session) ([]BackgroundCommand, error) {
	commands, err := claude.BackgroundCommands()
	if err != nil {
		return nil, claudeRPCError(err)
	}
	out := make([]BackgroundCommand, 0, len(commands))
	for _, c := range commands {
		out = append(out, BackgroundCommand{
			TaskID: c.ID, ToolCallID: c.ToolCallID, Description: c.Description, Status: c.Status, Summary: c.Summary,
		})
	}
	return out, nil
}

// openClaudeSubagent shows a Claude sub-agent read-only: its transcript, and
// its stream while it runs. The view lasts until it or its parent stops.
func (s *Service) openClaudeSubagent(
	parent *openSession, req AgentSessionOpenSubagentParams, connection *rpc.Connection,
) (AgentSessionAttachResult, error) {
	if open, err := s.lookup(req.ChildSessionID); err == nil {
		return s.attachChild(open, req, connection), nil
	}
	run, err := parent.claude.FindSubagent(req.ChildSessionID)
	if err != nil {
		return AgentSessionAttachResult{}, claudeRPCError(err)
	}
	events := newEventLog(run.ID, req.TabID, parent.workspaceID, nil)
	view := &claudeChildView{parent: parent.claude, id: run.ID, cwd: parent.cwd}
	open := &openSession{
		claudeChild: view, workspaceID: parent.workspaceID, cwd: parent.cwd, events: events,
		child: &childInfo{parentID: req.SessionID, runID: run.ID, role: run.Role},
	}
	open.unsubscribe = parent.claude.SubscribeChild(run.ID, func(event conversation.Event) {
		events.append(toWireEvent(event))
	})
	if !s.trackUnlessClosing(run.ID, open) {
		open.close("stopped")
		return AgentSessionAttachResult{}, workspaceClosing(parent.workspaceID)
	}
	return s.attachChild(open, req, connection), nil
}

// claudeChildView is a Claude sub-agent opened for reading.
type claudeChildView struct {
	parent *claudestream.Session
	id     string
	cwd    string
}

// claudeChildRuntime serves a Claude sub-agent's view.
type claudeChildRuntime struct{ v *claudeChildView }

func readOnlyChild(method string) error {
	return NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported,
		method+" is not supported for a Claude Code sub-agent")
}

func (r claudeChildRuntime) prompt(context.Context, AgentSessionPromptParams) (string, error) {
	return "", readOnlyChild(MethodAgentSessionPrompt)
}

func (r claudeChildRuntime) abort(context.Context) error {
	return readOnlyChild(MethodAgentSessionAbort)
}

func (r claudeChildRuntime) messages(_ context.Context, before string, limit int) (conversation.MessagePage, error) {
	page, err := r.v.parent.ChildMessages(r.v.id, before, limit)
	return page, claudeRPCError(err)
}

func (r claudeChildRuntime) stats() SessionStats { return SessionStats{} }

// stop leaves the sub-agent running; only the view ends.
func (r claudeChildRuntime) stop() bool { return false }

func (r claudeChildRuntime) snapshot(id string) SessionSnapshot {
	return SessionSnapshot{
		Protocol: AgentSessionProtocol, SessionID: id, Agent: AgentClaude, CWD: r.v.cwd,
		IsStreaming: r.v.parent.ChildRunning(r.v.id), Queue: PromptQueue{Steering: []string{}, FollowUp: []string{}},
		Unsupported: claudeChildUnsupported,
	}
}

func (r claudeChildRuntime) setModel(context.Context, ModelRef) (ModelInfo, error) {
	return ModelInfo{}, readOnlyChild(MethodAgentSessionSetModel)
}

func (r claudeChildRuntime) setThinkingLevel(context.Context, string) (string, error) {
	return "", readOnlyChild(MethodAgentSessionSetThinkingLevel)
}

func (r claudeChildRuntime) compact(context.Context, string) (CompactionResult, error) {
	return CompactionResult{}, readOnlyChild(MethodAgentSessionCompact)
}

// isSubagentNotFound reports a Claude sub-agent lookup that found nothing.
func isSubagentNotFound(err error) bool { return errors.Is(err, claudestream.ErrSubagentNotFound) }
