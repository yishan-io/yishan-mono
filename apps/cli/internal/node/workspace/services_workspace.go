package workspace

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
)

// Create accepts a workspace create; the worktree arrives with the
// create-completed event.
func (s *Service) Create(ctx context.Context, req rpc.WorkspaceCreateParams) (rpc.WorkspaceCreateResult, error) {
	result, err := s.app.Create(ctx, application.CreateCommand(req))
	if err != nil {
		return rpc.WorkspaceCreateResult{}, err
	}
	return rpc.WorkspaceCreateResult{
		ID: result.ID, Status: result.Status, WorkspaceName: result.WorkspaceName, Branch: result.Branch,
	}, nil
}

// Close closes a workspace.
func (s *Service) Close(ctx context.Context, req rpc.WorkspaceCloseParams) (rpc.WorkspaceCloseResult, error) {
	result, err := s.app.Close(ctx, application.CloseCommand(req))
	if err != nil {
		return rpc.WorkspaceCloseResult{}, err
	}
	return rpc.WorkspaceCloseResult{
		Workspace:             rpc.WorkspaceClosedRef{ID: result.WorkspaceID, Status: result.Status},
		WorkspaceID:           result.WorkspaceID,
		TerminalCleanupErrors: result.TerminalCleanupErrors,
	}, nil
}

// RefreshPullRequest refreshes the pull request of a workspace given by id or
// worktree path and answers the refreshed workspace.
func (s *Service) RefreshPullRequest(
	_ context.Context,
	req workspace.RefreshPullRequestRequest,
) (workspace.Workspace, error) {
	workspaceID := strings.TrimSpace(req.WorkspaceID)
	workspacePath := strings.TrimSpace(req.Path)
	if workspaceID == "" && workspacePath == "" {
		return workspace.Workspace{}, rpc.NewRPCError(rpc.CodeInvalidParams, "workspaceId or path is required")
	}

	ws, err := func() (workspace.Workspace, error) {
		if workspaceID != "" {
			return s.GetWorkspace(workspaceID)
		}
		resolvedWorkspace, ok := s.deps.Registry.GetByPath(workspacePath)
		if !ok {
			return workspace.Workspace{}, rpc.NewRPCError(rpc.CodeNotFound, "workspace not found")
		}
		return resolvedWorkspace, nil
	}()
	if err != nil {
		return workspace.Workspace{}, err
	}

	if ws.Kind != workspace.KindFolder {
		s.deps.PRTracker.EnsureTracked(ws.Path, false)
		s.deps.PRTracker.RefreshWorkspaceByPath(ws.Path)
	}

	return s.GetWorkspace(ws.ID)
}

// Rename stores a workspace's display name; the list returns it as name.
func (s *Service) Rename(ctx context.Context, req rpc.WorkspaceRenameParams) (rpc.WorkspaceRenameResult, error) {
	name := strings.TrimSpace(req.Name)
	if strings.TrimSpace(req.WorkspaceID) == "" || name == "" {
		return rpc.WorkspaceRenameResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "workspaceId and name are required")
	}
	if s.deps.Store == nil {
		return rpc.WorkspaceRenameResult{}, notFound()
	}
	if err := s.deps.Store.Update(ctx, req.WorkspaceID, workspace.StoredWorkspaceUpdate{Name: &name}); err != nil {
		if errors.Is(err, workspace.ErrWorkspaceNotFound) {
			return rpc.WorkspaceRenameResult{}, notFound()
		}
		return rpc.WorkspaceRenameResult{}, fmt.Errorf("rename workspace: %w", err)
	}
	return rpc.WorkspaceRenameResult{Renamed: true}, nil
}

// Health refreshes and reports the health of a workspace.
func (s *Service) Health(ctx context.Context, req rpc.WorkspaceHealthParams) (rpc.WorkspaceHealthResult, error) {
	ws, err := s.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return rpc.WorkspaceHealthResult{}, err
	}

	state, health, healthErr, err := s.RefreshHealth(ctx, req.WorkspaceID)
	if err != nil {
		return rpc.WorkspaceHealthResult{}, err
	}

	return rpc.WorkspaceHealthResult{
		WorkspaceID: req.WorkspaceID,
		State:       state,
		Health:      health,
		Path:        ws.Path,
		Error:       healthErr,
	}, nil
}

// OpenProject opens the listed workspaces of a project.
func (s *Service) OpenProject(
	ctx context.Context,
	req rpc.WorkspaceOpenProjectParams,
) (rpc.WorkspaceOpenProjectResult, error) {
	opened, skipped, openErrors := []string{}, []string{}, []string{}
	for _, entry := range req.Workspaces {
		workspaceID, didOpenWorkspace, err := s.openProjectWorkspace(ctx, entry)
		if err != nil {
			if workspaceID != "" {
				log.Warn().Err(err).Str("workspaceId", workspaceID).Str("path", strings.TrimSpace(entry.WorktreePath)).
					Msg("workspace.openProject: failed to open workspace")
				openErrors = append(openErrors, workspaceID+": "+err.Error())
				continue
			}
			openErrors = append(openErrors, err.Error())
			continue
		}
		if didOpenWorkspace {
			opened = append(opened, workspaceID)
			continue
		}
		skipped = append(skipped, workspaceID)
	}
	if len(opened) > 0 && s.deps.TokenUsage != nil {
		s.deps.TokenUsage.RequestRecentRecoveryScan("workspace.openProject")
	}

	return rpc.WorkspaceOpenProjectResult{
		Opened:  opened,
		Skipped: skipped,
		Errors:  openErrors,
	}, nil
}

// CloseProject stops the terminals of the listed workspaces.
func (s *Service) CloseProject(
	_ context.Context,
	req rpc.WorkspaceCloseProjectParams,
) (rpc.WorkspaceCloseProjectResult, error) {
	stopped := []string{}
	for _, wsID := range req.WorkspaceIDs {
		wsID = strings.TrimSpace(wsID)
		if wsID == "" {
			continue
		}
		s.deps.Terminals.StopAllForWorkspace(wsID)
		stopped = append(stopped, wsID)
	}

	return rpc.WorkspaceCloseProjectResult{Stopped: stopped}, nil
}
