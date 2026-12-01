package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"

	"github.com/rs/zerolog/log"
)

// Register registers the list, workspace.*, file.* and git.* methods.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodList, s.listWorkspaces)
	s.registerWorkspace(router)
	s.registerFile(router)
	s.registerGit(router)
}

// listWorkspaces lists the workspaces open in the registry.
func (s *Service) listWorkspaces(context.Context) ([]workspace.Workspace, error) {
	return s.deps.Registry.List(), nil
}

// onTerminals adapts a terminal manager method to a table method.
func onTerminals[Req, Res any](
	s *Service,
	fn func(*term.Manager, Req) (Res, error),
) func(context.Context, Req) (Res, error) {
	return func(_ context.Context, req Req) (Res, error) {
		return fn(s.deps.Terminals, req)
	}
}

// registerWorkspace registers the workspace.* methods. setActive and
// syncContextLink only forward to the terminal manager and the workspace
// package; every other method has logic of its own and is a Service method.
func (s *Service) registerWorkspace(router *rpc.Router) {
	rpc.Register(router, rpc.MethodWorkspaceCreate, s.Create)
	rpc.Register(router, rpc.MethodWorkspaceClose, s.Close)
	rpc.Register(router, rpc.MethodWorkspaceRefreshPullRequest, s.RefreshPullRequest)
	rpc.Register(router, rpc.MethodWorkspaceListPullRequests, s.ListPullRequests)
	rpc.Register(router, rpc.MethodWorkspaceSetActive, onTerminals(s, (*term.Manager).SetActiveWorkspace))
	rpc.Register(router, rpc.MethodWorkspaceRename, s.Rename)
	rpc.Register(router, rpc.MethodWorkspaceSyncContextLink, rpc.WithoutContext(contextlink.Sync))
	rpc.Register(router, rpc.MethodWorkspaceHealth, s.Health)
	rpc.Register(router, rpc.MethodWorkspaceOpenProject, s.OpenProject)
	rpc.Register(router, rpc.MethodWorkspaceCloseProject, s.CloseProject)
	rpc.Register(router, rpc.MethodWorkspaceImportLocalPath, s.ImportLocalPath)
	rpc.RegisterOptionalParams(router, rpc.MethodWorkspaceListLocalFolders, s.ListLocalFolders)
	rpc.Register(router, rpc.MethodWorkspaceAdoptLocalFolders, s.AdoptLocalFolders)
	rpc.Register(router, rpc.MethodWorkspaceDeleteLocalFolder, s.DeleteLocalFolder)
}

// Create accepts a workspace create; the worktree arrives with the
// create-completed event.
func (s *Service) Create(ctx context.Context, req workspace.CreateCommand) (rpc.WorkspaceCreateResult, error) {
	result, err := s.create(ctx, req)
	if err != nil {
		return rpc.WorkspaceCreateResult{}, err
	}
	return rpc.WorkspaceCreateResult{
		ID: result.ID, Status: result.Status, WorkspaceName: result.WorkspaceName, Branch: result.Branch,
	}, nil
}

// Close closes a workspace.
func (s *Service) Close(ctx context.Context, req workspace.CloseCommand) (rpc.WorkspaceCloseResult, error) {
	result, err := s.closeCommand(ctx, req)
	if err != nil {
		return rpc.WorkspaceCloseResult{}, err
	}
	return rpc.WorkspaceCloseResult{
		Workspace:             rpc.WorkspaceClosedRef{ID: req.WorkspaceID, Status: string(workspace.StatusClosed)},
		WorkspaceID:           req.WorkspaceID,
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
		s.deps.PRTracker.RefreshByPath(ws.Path)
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
	if err := s.deps.Store.Update(ctx, req.WorkspaceID, workspace.RecordUpdate{Name: &name}); err != nil {
		if errors.Is(err, workspace.ErrNotFound) {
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
