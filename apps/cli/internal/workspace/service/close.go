package service

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

// Close accepts a workspace close and cleans up in the background. This machine
// owns every workspace it lists.
func (s *Service) Close(ctx context.Context, req workspace.CloseCommand) (rpc.WorkspaceCloseResult, error) {
	item, err := s.acceptClose(ctx, req)
	if err != nil {
		return rpc.WorkspaceCloseResult{}, err
	}
	go s.runCleanup(s.background, item)
	// The desktop refreshes its lists on this, so a close by an agent or the
	// CLI shows there too; it skips the refresh for a close it made itself.
	s.PublishSnapshotChanged("", req.WorkspaceID, "closed")
	return rpc.WorkspaceCloseResult{
		Workspace:   rpc.WorkspaceClosedRef{ID: req.WorkspaceID, Status: string(workspace.StatusClosed)},
		WorkspaceID: req.WorkspaceID,
	}, nil
}

// acceptClose queues the cleanup and hides the workspace from every list. The
// Local Task is released here, so it can start a new workspace right away.
func (s *Service) acceptClose(
	ctx context.Context,
	req workspace.CloseCommand,
) (workspacestore.PendingCleanup, error) {
	ws, err := s.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return workspacestore.PendingCleanup{}, err
	}
	if err := s.refusePrimary(ctx, req.WorkspaceID); err != nil {
		return workspacestore.PendingCleanup{}, err
	}
	postScript, err := s.postScript(ctx, ws.ProjectID)
	if err != nil {
		return workspacestore.PendingCleanup{}, err
	}
	branch, err := s.branchToRemove(ctx, req)
	if err != nil {
		return workspacestore.PendingCleanup{}, err
	}
	item := workspacestore.PendingCleanup{
		WorkspaceID: ws.ID, Path: ws.Path, Branch: branch, RemoveBranch: req.RemoveBranch,
		ForceWorktree: req.ForceWorktree, ForceBranch: req.ForceBranch, PostHook: postScript,
	}
	if s.deps.CleanupStore != nil {
		if err := s.deps.CleanupStore.AcceptClose(ctx, item); err != nil {
			return workspacestore.PendingCleanup{}, err
		}
	}
	if s.deps.UnlinkLocalTaskWorkspace != nil {
		if err := s.deps.UnlinkLocalTaskWorkspace(ctx, ws.ID); err != nil {
			log.Warn().Err(err).Str("workspaceId", ws.ID).Msg("failed to unlink the Local Task of a closed workspace")
		}
	}
	return item, nil
}

// branchToRemove returns the recorded branch. The worktree may have another one
// checked out, which must not be the one deleted.
// refusePrimary keeps a project's own checkout open: closing it would remove
// the project's folder. Only a workspace the store does not know is let through,
// as before the check.
func (s *Service) refusePrimary(ctx context.Context, workspaceID string) error {
	if s.deps.WorkspaceStore == nil {
		return nil
	}
	record, err := s.deps.WorkspaceStore.Get(ctx, workspaceID)
	if err != nil || record.Kind != workspace.KindPrimary {
		return nil
	}
	return rpc.NewError(rpc.CodeInvalidParams, "a project's own checkout cannot be closed: "+workspaceID)
}

func (s *Service) branchToRemove(ctx context.Context, req workspace.CloseCommand) (string, error) {
	if !req.RemoveBranch || s.deps.WorkspaceStore == nil {
		return "", nil
	}
	record, err := s.deps.WorkspaceStore.Get(ctx, req.WorkspaceID)
	if err != nil {
		return "", fmt.Errorf("read the branch of a closing workspace: %w", err)
	}
	return stringValue(record.Branch), nil
}

// postScript reads the script to run before the worktree is removed. It is
// queued with the close, so a retry runs the script as it was at that time.
func (s *Service) postScript(ctx context.Context, projectID string) (string, error) {
	if s.deps.Project == nil || projectID == "" {
		return "", nil
	}
	owner, found, err := s.deps.Project(ctx, projectID)
	if err != nil {
		return "", fmt.Errorf("read the project's post script: %w", err)
	}
	if !found {
		return "", nil // The project was deleted before its workspace.
	}
	return strings.TrimSpace(owner.PostScript), nil
}
