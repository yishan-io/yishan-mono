package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

// closeCommand validates the workspace.close request and closes
// the workspace on this machine, which owns every workspace it lists.
func (s *Service) closeCommand(ctx context.Context, command workspace.CloseCommand) (workspace.CloseResult, error) {
	if strings.TrimSpace(command.ProjectID) == "" {
		return workspace.CloseResult{}, apperror.New(apperror.InvalidParams, "projectId is required")
	}
	return s.CloseLocal(ctx, command)
}

// CloseLocal runs the local close pipeline. Until closeWorkspace reports a
// removed worktree every failure restores runtime before reopening admission.
func (s *Service) CloseLocal(ctx context.Context, command workspace.CloseCommand) (workspace.CloseResult, error) {
	ws, wsErr, err := s.prepareClose(command)
	if err != nil {
		return workspace.CloseResult{}, err
	}
	terminalErrors := s.stopWorkspaceTerminals(command.WorkspaceID)
	handle, err := s.beginAgentCleanup(ctx, command.WorkspaceID)
	if err != nil {
		return s.abortAfterRestore(command.WorkspaceID, ws, wsErr, handle, terminalErrors, err)
	}
	if err := s.summarizeCloseAgents(command, false); err != nil {
		return s.abortAfterRestore(command.WorkspaceID, ws, wsErr, handle, terminalErrors, err)
	}
	teardown, teardownErr := s.closeWorkspace(ctx, command)
	teardown.TerminalCleanupErrors = terminalErrors
	if !teardown.WorktreeRemoved && teardownErr != nil {
		return s.abortAfterRestore(command.WorkspaceID, ws, wsErr, handle, terminalErrors, teardownErr)
	}
	return s.finishClose(ctx, command, handle, teardown, teardownErr)
}

func (s *Service) abortAfterRestore(
	workspaceID string,
	ws workspace.Workspace,
	wsErr error,
	handle AgentCleanup,
	terminalErrors []string,
	closeErr error,
) (workspace.CloseResult, error) {
	if restoreErr := s.restoreCloseFailure(ws, wsErr); restoreErr != nil {
		// Keep the closing marker: runtime restoration is incomplete, so reopening
		// Pi admission could let a process use an unsafe worktree.
		return workspace.CloseResult{TerminalCleanupErrors: terminalErrors}, errors.Join(closeErr, restoreErr)
	}
	markErr := s.markCleanupFailure(workspaceID, closeErr)
	s.abortAgentCleanup(handle)
	return workspace.CloseResult{TerminalCleanupErrors: terminalErrors}, errors.Join(closeErr, markErr)
}

func (s *Service) prepareClose(closeReq workspace.CloseCommand) (workspace.Workspace, error, error) {
	if err := s.deps.Registry.SetState(closeReq.WorkspaceID, workspace.StateClosing, workspace.HealthOK); err != nil {
		log.Warn().Err(err).Str("workspaceId", closeReq.WorkspaceID).Msg("failed to mark workspace closing")
	}
	if s.deps.TokenUsage != nil {
		s.deps.TokenUsage.ScanNow("close")
	}
	ws, wsErr := s.lookupCloseWorkspace(closeReq.WorkspaceID)
	if wsErr != nil {
		return ws, wsErr, nil
	}
	if err := s.registerCloseCleanup(closeReq, ws); err != nil {
		restoreErr := s.restoreCloseFailure(ws, wsErr)
		return ws, wsErr, errors.Join(err, restoreErr)
	}
	s.unwatch(ws.Path)
	s.stopTracking(ws.ID)
	return ws, nil, nil
}

func (s *Service) finishClose(
	ctx context.Context,
	closeReq workspace.CloseCommand,
	handle AgentCleanup,
	teardown workspace.CloseResult,
	teardownErr error,
) (workspace.CloseResult, error) {
	// The worktree and runtime are gone. Commit before updating persisted state:
	// no post-removal error can reopen agent admission.
	s.commitAgentCleanup(handle)
	if err := s.removeCleanup(closeReq.WorkspaceID); err != nil {
		log.Warn().
			Err(err).
			Str("workspaceId", closeReq.WorkspaceID).
			Msg("failed to remove workspace cleanup entry after close")
	}
	persistErr := s.MarkClosed(ctx, closeReq.WorkspaceID)
	var unlinkErr error
	if s.deps.UnlinkLocalTaskWorkspace != nil {
		unlinkErr = s.deps.UnlinkLocalTaskWorkspace(ctx, closeReq.WorkspaceID)
	}
	s.notifyWorkspaceAvailabilityChanged()
	s.clearAgentUsage(closeReq.WorkspaceID)
	teardown.WorktreeRemoved = true
	return teardown, errors.Join(teardownErr, persistErr, unlinkErr)
}

func (s *Service) notifyWorkspaceAvailabilityChanged() {
	if s.deps.WorkspaceAvailabilityChanged != nil {
		s.deps.WorkspaceAvailabilityChanged()
	}
}

func (s *Service) beginAgentCleanup(ctx context.Context, workspaceID string) (AgentCleanup, error) {
	if s.deps.BeginAgentCleanup == nil {
		return nil, nil
	}
	return s.deps.BeginAgentCleanup(ctx, workspaceID)
}

func (s *Service) summarizeCloseAgents(closeReq workspace.CloseCommand, agentSummaryDone bool) error {
	if agentSummaryDone || s.deps.CleanupStore == nil {
		return nil
	}
	claimed, err := s.deps.CleanupStore.ClaimAgentSummary(closeReq.WorkspaceID)
	if err != nil || !claimed {
		return err
	}
	s.summarizeUsedAgents(closeReq.WorkspaceID, closeReq)
	return nil
}

func (s *Service) abortAgentCleanup(handle AgentCleanup) {
	if handle != nil {
		handle.Abort()
	}
}

func (s *Service) commitAgentCleanup(handle AgentCleanup) {
	if handle != nil {
		handle.Commit()
	}
}

func (s *Service) restoreCloseFailure(ws workspace.Workspace, wsErr error) error {
	if wsErr != nil {
		return nil
	}
	if err := s.deps.Registry.SetState(ws.ID, workspace.StateActive, workspace.HealthOK); err != nil {
		return fmt.Errorf("restore workspace state: %w", err)
	}
	if err := s.WatchAndTrack(ws); err != nil {
		// State active without watchers is not a valid restored runtime. Return it
		// to closing and keep the agent cleanup marker installed.
		if stateErr := s.deps.Registry.SetState(ws.ID, workspace.StateClosing, workspace.HealthOK); stateErr != nil {
			return errors.Join(
				fmt.Errorf("restore workspace watchers: %w", err),
				fmt.Errorf("return workspace to closing: %w", stateErr),
			)
		}
		return fmt.Errorf("restore workspace watchers: %w", err)
	}
	return nil
}

func (s *Service) registerCloseCleanup(closeReq workspace.CloseCommand, ws workspace.Workspace) error {
	return s.registerCleanup(workspace.ClosePathRequest{
		WorkspaceID: closeReq.WorkspaceID, Path: ws.Path, Branch: closeReq.Branch,
		RemoveBranch: closeReq.RemoveBranch, ForceWorktree: closeReq.ForceWorktree,
		ForceBranch: closeReq.ForceBranch, PostHook: closeReq.PostHook,
	})
}

func (s *Service) summarizeUsedAgents(workspaceID string, closeReq workspace.CloseCommand) {
	if s.deps.Memory == nil {
		return
	}
	agents := s.getAgentUsage(workspaceID)
	if len(agents) == 0 {
		return
	}
	ws, err := s.GetWorkspace(workspaceID)
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", workspaceID).Msg("cannot resolve workspace for agent summarization")
		return
	}
	log.Info().Strs("agents", agents).Str("workspaceId", workspaceID).Msg("summarizing agents used in workspace")
	for _, agent := range agents {
		s.deps.Memory.SummarizeSession(agent, ws.Path, ws.ProjectID)
	}
}
