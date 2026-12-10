package service

import (
	"context"
	"runtime"
	"strings"

	"github.com/rs/zerolog/log"

	agentkind "yishan/apps/cli/internal/agent/kind"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
)

// taskPromptEnv carries a terminal task run's prompt into the shell, so the
// prompt never passes through shell quoting.
const taskPromptEnv = "YISHAN_TASK_PROMPT"

// runTaskRun starts the task run a new workspace was created for. The create
// follow-up (the agent service) runs it as a chat: the Yishan agent's, or a
// Claude Code chat (mode B). A Claude run opens in a terminal instead when
// the user chose that, or when its chat fails to start.
func (s *Service) runTaskRun(plan workspace.CreatePlan, created workspace.Workspace) workspace.TaskRunResult {
	if plan.LocalCreate == nil || plan.LocalCreate.TaskRun == nil ||
		plan.LocalCreate.TaskRun.AgentKind != agentkind.Claude {
		if s.deps.CreateFollowUp == nil {
			return workspace.TaskRunResult{}
		}
		return s.deps.CreateFollowUp.AfterCreate(plan, created)
	}
	taskRun := *plan.LocalCreate.TaskRun
	if s.claudeOpensInTerminal() || s.deps.CreateFollowUp == nil {
		return s.startTerminalTaskRun(created, taskRun)
	}
	if result := s.deps.CreateFollowUp.AfterCreate(plan, created); result.Status != "failed" {
		return result
	}
	log.Warn().Str("workspaceId", created.ID).Msg("task run: the Claude Code chat failed; opening a terminal")
	return s.startTerminalTaskRun(created, taskRun)
}

// claudeOpensInTerminal reports whether the user chose to run Claude Code in
// a terminal (mode A) rather than as a chat.
func (s *Service) claudeOpensInTerminal() bool {
	return s.deps.ClaudeOpensInTerminal != nil && s.deps.ClaudeOpensInTerminal(context.Background())
}

// startTerminalTaskRun opens a terminal in the workspace and types the agent
// command into the user's shell: the agent runs interactively, the user can
// keep talking to it, and the shell stays when it exits. The desktop shows a
// terminal the daemon starts on its own, so the result carries no session.
func (s *Service) startTerminalTaskRun(
	created workspace.Workspace, taskRun workspace.TaskRunConfig,
) workspace.TaskRunResult {
	logger := log.With().Str("workspaceId", created.ID).Str("agentKind", taskRun.AgentKind).Logger()
	if s.deps.Terminals == nil {
		logger.Warn().Msg("task run: no terminals")
		return workspace.TaskRunResult{Status: "failed"}
	}
	started, err := s.deps.Terminals.Start(context.Background(), created.Path, term.StartRequest{
		WorkspaceID: created.ID,
		ProjectID:   created.ProjectID,
		Env:         []string{taskPromptEnv + "=" + taskRun.Prompt},
		TabID:       "task-" + created.ID,
		PaneID:      "pane-task-" + created.ID,
		Title:       workspace.TaskRunTitle(taskRun.Prompt),
		AgentKind:   taskRun.AgentKind,
	})
	if err != nil {
		logger.Warn().Err(err).Msg("task run: failed to start a terminal")
		return workspace.TaskRunResult{Status: "failed"}
	}
	line := claudeCommandLine(runtime.GOOS, taskRun.Model) + "\r"
	if _, err := s.deps.Terminals.Send(term.SendRequest{SessionID: started.SessionID, Input: line}); err != nil {
		logger.Warn().Err(err).Str("sessionId", started.SessionID).Msg("task run: failed to send the agent command")
		return workspace.TaskRunResult{Status: "failed"}
	}
	logger.Info().Str("sessionId", started.SessionID).Msg("task run: terminal started")
	return workspace.TaskRunResult{Status: "started"}
}

// claudeCommandLine is the shell line that starts Claude Code with the task
// prompt from taskPromptEnv. It names `claude` rather than a resolved path so
// the shell finds Yishan's wrapper, which reports the session's state.
func claudeCommandLine(goos, model string) string {
	prompt := `"$` + taskPromptEnv + `"`
	if goos == "windows" {
		prompt = `"%` + taskPromptEnv + `%"`
	}
	line := "claude " + prompt
	if model = strings.TrimSpace(model); model != "" {
		line += " --model " + shellQuote(model)
	}
	return line
}

// shellQuote quotes value for a POSIX shell when it holds anything but plain
// characters.
func shellQuote(value string) string {
	if !strings.ContainsAny(value, " \t\n\r'\"$`\\;&|<>()*?[]{}!#~") {
		return value
	}
	return "'" + strings.ReplaceAll(value, "'", `'\''`) + "'"
}
