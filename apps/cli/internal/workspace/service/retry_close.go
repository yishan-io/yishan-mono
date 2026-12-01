package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// RetryClose completes a persisted close retry through the same agent cleanup,
// summarization, usage cleanup, and persistence finalization as CloseLocal.
func (s *Service) RetryClose(ctx context.Context, cleanup workspacestore.PendingWorkspaceCleanup) error {
	ws, isRuntimeOpen := s.prepareRetryRuntime(cleanup)
	terminalErrors := s.stopWorkspaceTerminals(cleanup.WorkspaceID)
	handle, err := s.beginAgentCleanup(ctx, cleanup.WorkspaceID)
	if err != nil {
		return s.abortRetry(cleanup, ws, isRuntimeOpen, handle, err)
	}
	closeReq := retryCloseRequest(cleanup)
	if err := s.summarizeCloseAgents(closeReq, cleanup.AgentSummaryDone); err != nil {
		return s.abortRetry(cleanup, ws, isRuntimeOpen, handle, err)
	}
	result, err := s.ClosePath(ctx, retryClosePathRequest(cleanup))
	if err != nil && !result.WorktreeRemoved {
		return s.abortRetry(cleanup, ws, isRuntimeOpen, handle, errors.Join(err, terminalErrorsError(terminalErrors)))
	}
	s.removeFromMemory(cleanup.WorkspaceID)
	s.notifyWorkspaceAvailabilityChanged()
	s.commitAgentCleanup(handle)
	return s.finishRetry(ctx, cleanup, err)
}

func (s *Service) prepareRetryRuntime(cleanup workspacestore.PendingWorkspaceCleanup) (workspace.Workspace, bool) {
	ws, err := s.lookupCloseWorkspace(cleanup.WorkspaceID)
	if err != nil {
		return workspace.Workspace{}, false
	}
	_ = s.deps.Registry.SetState(ws.ID, workspace.StateClosing, workspace.HealthOK)
	s.unwatch(ws.Path)
	s.stopTracking(ws.ID)
	return ws, true
}

func (s *Service) abortRetry(
	cleanup workspacestore.PendingWorkspaceCleanup,
	ws workspace.Workspace,
	isRuntimeOpen bool,
	handle AgentCleanup,
	closeErr error,
) error {
	restoreErr := s.restoreRetryRuntime(ws, isRuntimeOpen)
	if restoreErr != nil {
		// Keep the cleanup marker and its admission block: a partially restored
		// runtime cannot safely accept a new agent process.
		return errors.Join(closeErr, restoreErr, s.markCleanupFailure(cleanup.WorkspaceID, closeErr))
	}
	s.abortAgentCleanup(handle)
	return errors.Join(closeErr, s.markCleanupFailure(cleanup.WorkspaceID, closeErr))
}

func (s *Service) restoreRetryRuntime(ws workspace.Workspace, isRuntimeOpen bool) error {
	if !isRuntimeOpen {
		return nil
	}
	if err := s.deps.Registry.SetState(ws.ID, workspace.StateActive, workspace.HealthOK); err != nil {
		return fmt.Errorf("restore retry workspace state: %w", err)
	}
	if err := s.WatchAndTrack(ws); err != nil {
		if stateErr := s.deps.Registry.SetState(ws.ID, workspace.StateClosing, workspace.HealthOK); stateErr != nil {
			return errors.Join(
				fmt.Errorf("restore retry workspace watchers: %w", err),
				fmt.Errorf("return retry workspace to closing: %w", stateErr),
			)
		}
		return fmt.Errorf("restore retry workspace watchers: %w", err)
	}
	return nil
}

func (s *Service) finishRetry(
	ctx context.Context,
	cleanup workspacestore.PendingWorkspaceCleanup,
	closeErr error,
) error {
	persistErr := s.MarkClosed(ctx, cleanup.WorkspaceID)
	s.clearAgentUsage(cleanup.WorkspaceID)
	if err := s.removeCleanup(cleanup.WorkspaceID); err != nil {
		return errors.Join(closeErr, persistErr, err)
	}
	return errors.Join(closeErr, persistErr)
}

func retryCloseRequest(cleanup workspacestore.PendingWorkspaceCleanup) workspace.CloseCommand {
	return workspace.CloseCommand{
		WorkspaceID:   cleanup.WorkspaceID,
		Branch:        cleanup.Branch,
		RemoveBranch:  cleanup.RemoveBranch,
		ForceWorktree: cleanup.ForceWorktree,
		ForceBranch:   cleanup.ForceBranch,
		PostHook:      cleanup.PostHook,
	}
}

func retryClosePathRequest(cleanup workspacestore.PendingWorkspaceCleanup) workspace.ClosePathRequest {
	return workspace.ClosePathRequest{
		WorkspaceID:   cleanup.WorkspaceID,
		Path:          cleanup.Path,
		Branch:        cleanup.Branch,
		RemoveBranch:  cleanup.RemoveBranch,
		ForceWorktree: cleanup.ForceWorktree,
		ForceBranch:   cleanup.ForceBranch,
		PostHook:      cleanup.PostHook,
	}
}

func terminalErrorsError(terminalErrors []string) error {
	if len(terminalErrors) == 0 {
		return nil
	}
	return errors.New("terminal cleanup failed")
}
