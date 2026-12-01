package chat

import (
	"context"
	"encoding/json"
	"strings"

	agentprocess "yishan/apps/cli/internal/agent/pi/chat/process"
	"yishan/apps/cli/internal/agent/pi/chat/session"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

// AfterCreate starts an optional task run as a Pi RPC session, including on headless nodes.
func (s *Service) AfterCreate(prepared workspace.CreatePlan, created workspace.Workspace) workspace.TaskRunResult {
	if prepared.LocalCreate == nil || prepared.LocalCreate.TaskRun == nil {
		return workspace.TaskRunResult{}
	}
	taskRun := prepared.LocalCreate.TaskRun
	return s.startTaskRunChatSession(created, taskRun)
}

func (s *Service) startTaskRunChatSession(
	created workspace.Workspace,
	taskRun *workspace.TaskRunConfig,
) workspace.TaskRunResult {
	admission, err := s.piSessions.Admit(created.ID)
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: workspace is closing")
		return workspace.TaskRunResult{Status: "failed"}
	}
	return s.startAdmittedTaskRun(created, taskRun, admission)
}

func (s *Service) startAdmittedTaskRun(
	created workspace.Workspace,
	taskRun *workspace.TaskRunConfig,
	admission *session.Admission,
) workspace.TaskRunResult {
	defer s.piSessions.ReleaseAdmission(admission)
	// Exited processes leave task run metadata behind; completion must not
	// restart an already registered run or deliver its prompt again.
	if registered, exists := s.piSessions.Get("task-" + created.ID); exists && registered.TaskRun {
		return workspace.TaskRunResult{Status: "failed"}
	}
	session, sessionID, tabID, ok := s.startTaskRunPiProcess(created, taskRun)
	if !ok {
		return workspace.TaskRunResult{Status: "failed"}
	}
	if !s.registerTaskRunAdmission(admission, created, sessionID, tabID, session) {
		return workspace.TaskRunResult{Status: "failed"}
	}
	return s.sendTaskRunPrompt(created, taskRun, sessionID, session)
}

func (s *Service) startTaskRunPiProcess(
	created workspace.Workspace,
	taskRun *workspace.TaskRunConfig,
) (*agentprocess.Session, string, string, bool) {
	sessionID := "task-" + created.ID
	tabID := sessionID
	extraEnv, ok := s.buildTaskRunExtraEnv(created, tabID)
	if !ok || s.deps.AgentLifecycleCtx.Err() != nil {
		return nil, "", "", false
	}
	session, err := s.deps.AgentMgr.Start(
		s.deps.AgentLifecycleCtx,
		s.taskRunStartOptions(created, taskRun, sessionID, tabID, extraEnv),
	)
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to start pi session")
		return nil, "", "", false
	}
	return session, sessionID, tabID, true
}

func (s *Service) buildTaskRunExtraEnv(created workspace.Workspace, tabID string) ([]string, bool) {
	extraEnv, err := buildPiStartExtraEnv(
		rpc.PiStartParams{TabID: tabID, PaneID: "pane-" + tabID, WorkspaceID: created.ID},
		created,
		s.deps.DaemonWSEndpoint,
	)
	if err == nil {
		return extraEnv, true
	}
	log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to build pi session env")
	return nil, false
}

func (s *Service) taskRunStartOptions(
	created workspace.Workspace,
	taskRun *workspace.TaskRunConfig,
	sessionID, tabID string,
	extraEnv []string,
) agentprocess.StartOptions {
	args := []string{"--mode", "rpc", "--name", tabID, "--approve", "--session-id", sessionID}
	if model := strings.TrimSpace(taskRun.Model); model != "" {
		args = append(args, "--model", model)
	}
	return agentprocess.StartOptions{
		SessionID:        sessionID,
		TabID:            tabID,
		WorkspaceID:      created.ID,
		Binary:           "pi",
		Args:             args,
		CWD:              created.Path,
		ExtraEnv:         extraEnv,
		DaemonWSEndpoint: s.deps.DaemonWSEndpoint,
		OnEvent:          s.makePiEventCallback(sessionID),
		OnExit:           s.handlePiSessionExit,
	}
}

func (s *Service) registerTaskRunAdmission(
	admission *session.Admission,
	created workspace.Workspace,
	sessionID, tabID string,
	proc *agentprocess.Session,
) bool {
	if s.afterProcessStart != nil {
		s.afterProcessStart()
	}
	if s.piSessions.RegisterAdmission(admission, sessionID, nil, proc, tabID, created.Path, true) {
		return true
	}
	stopErr := s.stopProcess(proc)
	s.piSessions.RejectAdmission(admission, sessionID, nil, proc, tabID, created.Path, true, stopErr)
	if stopErr != nil {
		log.Warn().
			Err(stopErr).
			Str("workspaceId", created.ID).
			Msg("task run: failed to stop session crossing workspace close")
	}
	return false
}

func (s *Service) sendTaskRunPrompt(
	created workspace.Workspace,
	taskRun *workspace.TaskRunConfig,
	sessionID string,
	proc *agentprocess.Session,
) workspace.TaskRunResult {
	promptCmd, err := json.Marshal(map[string]any{"type": "prompt", "message": taskRun.Prompt})
	if err == nil {
		err = proc.Send(promptCmd)
	}
	if err != nil {
		s.cleanupTaskRunSession(sessionID)
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("task run: failed to send prompt to pi session")
		return workspace.TaskRunResult{Status: "failed"}
	}
	log.Info().Str("workspaceId", created.ID).Str("sessionId", sessionID).Msg("task run: pi session started")
	title := buildTaskRunTerminalTitle(taskRun.Prompt, taskRun.AgentKind)
	s.piSessions.SetTitle(sessionID, title)
	return workspace.TaskRunResult{Status: "started", SessionID: sessionID, Title: title}
}

// cleanupTaskRunSession stops a just-started task run pi session and removes it
// from the registry when the run cannot proceed (e.g. prompt send failed).
func (s *Service) cleanupTaskRunSession(sessionID string) {
	if err := s.stopRegisteredSession(context.Background(), sessionID); err != nil {
		log.Warn().Err(err).Str("sessionId", sessionID).Msg("task run: failed to stop pi session after prompt failure")
	}
}

func buildTaskRunTerminalTitle(prompt string, agentKind string) string {
	trimmedPrompt := strings.TrimSpace(prompt)
	if trimmedPrompt != "" {
		truncatedPrompt := truncateRunes(trimmedPrompt, 40)
		return "Task: " + truncatedPrompt
	}

	trimmedAgentKind := strings.TrimSpace(agentKind)
	if trimmedAgentKind != "" {
		return "Task Run - " + trimmedAgentKind
	}

	return "Task Run"
}

func truncateRunes(value string, limit int) string {
	if limit <= 0 {
		return ""
	}
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}
	return string(runes[:limit])
}
