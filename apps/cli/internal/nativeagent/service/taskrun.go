package service

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/workspace"
)

// taskRunTitleRunes bounds the chat title taken from a task run's prompt.
const taskRunTitleRunes = 40

// AfterCreate runs the task a new workspace was created for: it opens a
// session in the workspace and sends the prompt. The desktop opens the chat
// from the returned session id and replays its events. A nil service (the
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
	if err := s.startTaskRun(ctx, created, sessionID, taskRun.Model); err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to start a session")
		return workspace.TaskRunResult{Status: "failed"}
	}
	if _, err := s.Prompt(ctx, AgentSessionPromptParams{SessionID: sessionID, Text: taskRun.Prompt}); err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to send the prompt")
		_, _ = s.Stop(ctx, AgentSessionRef{SessionID: sessionID})
		return workspace.TaskRunResult{Status: "failed"}
	}
	title := taskRunTitle(taskRun.Prompt)
	if _, err := s.Rename(ctx, AgentSessionRenameParams{SessionID: sessionID, Title: title}); err != nil {
		log.Warn().Err(err).Str("sessionId", sessionID).Msg("task run: failed to name the session")
	}
	return workspace.TaskRunResult{Status: "started", SessionID: sessionID, Title: title}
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

func taskRunTitle(prompt string) string {
	runes := []rune(strings.TrimSpace(prompt))
	if len(runes) == 0 {
		return "Task Run"
	}
	if len(runes) > taskRunTitleRunes {
		return "Task: " + string(runes[:taskRunTitleRunes]) + "…"
	}
	return "Task: " + string(runes)
}
