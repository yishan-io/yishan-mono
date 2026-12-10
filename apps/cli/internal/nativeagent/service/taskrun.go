package service

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/workspace"
)

// AfterCreate runs the task a new workspace was created for: it opens a
// session in the workspace and sends the prompt. The desktop opens the chat
// from the returned session id and agent, and replays its events. A
// `claude` task run opens a Claude Code chat (mode B). A nil service (the
// agent is off) fails every task run.
func (s *Service) AfterCreate(plan workspace.CreatePlan, created workspace.Workspace) workspace.TaskRunResult {
	if plan.LocalCreate == nil || plan.LocalCreate.TaskRun == nil {
		return workspace.TaskRunResult{}
	}
	taskRun := plan.LocalCreate.TaskRun
	if s == nil {
		log.Warn().Str("workspaceId", created.ID).Msg("task run: the Yishan agent is unavailable")
		return workspace.TaskRunResult{Status: "failed"}
	}
	ctx := context.Background()
	sessionID := uuid.NewString()
	agent := AgentYs
	start := s.startTaskRun
	if taskRun.AgentKind == agentkind.Claude {
		agent, start = AgentClaude, s.startClaudeTaskRun
	}
	if err := start(ctx, created, sessionID, taskRun.Model); err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Str("agent", agent).
			Msg("task run: failed to start a session")
		return workspace.TaskRunResult{Status: "failed"}
	}
	if _, err := s.Prompt(ctx, AgentSessionPromptParams{SessionID: sessionID, Text: taskRun.Prompt}); err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to send the prompt")
		_, _ = s.Stop(ctx, AgentSessionRef{SessionID: sessionID})
		return workspace.TaskRunResult{Status: "failed"}
	}
	title := workspace.TaskRunTitle(taskRun.Prompt)
	if agent == AgentYs { // a Claude session's name stays with the desktop's tab
		if _, err := s.Rename(ctx, AgentSessionRenameParams{SessionID: sessionID, Title: title}); err != nil {
			log.Warn().Err(err).Str("sessionId", sessionID).Msg("task run: failed to name the session")
		}
	}
	return workspace.TaskRunResult{Status: "started", SessionID: sessionID, Title: title, Agent: agent}
}

// startClaudeTaskRun opens a Claude Code chat, with the task's model (a
// Claude model alias such as "opus") when one is given and Claude Code takes
// it; otherwise the chat keeps Claude Code's own default.
func (s *Service) startClaudeTaskRun(ctx context.Context, created workspace.Workspace, sessionID, model string) error {
	_, err := s.Start(ctx, nil, AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: sessionID, TabID: sessionID, PaneID: "pane-" + sessionID,
		WorkspaceID: created.ID, CWD: created.Path, Agent: AgentClaude,
	})
	if err != nil {
		return err
	}
	if model = strings.TrimSpace(model); model != "" {
		ref := AgentSessionSetModelParams{SessionID: sessionID, Model: ModelRef{ID: model}}
		if _, err := s.SetModel(ctx, ref); err != nil {
			log.Warn().Err(err).Str("sessionId", sessionID).Str("model", model).
				Msg("task run: Claude Code kept its model")
		}
	}
	return nil
}

// startTaskRun opens the session with the task's model, or with the default
// one when the agent cannot use it. model is "provider/id".
func (s *Service) startTaskRun(ctx context.Context, created workspace.Workspace, sessionID, model string) error {
	params := AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: sessionID, TabID: sessionID, PaneID: "pane-" + sessionID,
		WorkspaceID: created.ID, CWD: created.Path,
	}
	if provider, id, ok := strings.Cut(strings.TrimSpace(model), "/"); ok && provider != "" && id != "" {
		withModel := params
		withModel.Model = &ModelRef{Provider: provider, ID: id}
		if _, err := s.Start(ctx, nil, withModel); err == nil {
			return nil
		}
	}
	_, err := s.Start(ctx, nil, params)
	return err
}
