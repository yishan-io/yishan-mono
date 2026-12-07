package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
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

// registerWorkspace registers the workspace.* methods. setActive only
// forwards to the terminal manager; every other method is a Service method.
func (s *Service) registerWorkspace(router *rpc.Router) {
	rpc.Register(router, rpc.MethodWorkspaceCreate, s.Create)
	rpc.Register(router, rpc.MethodWorkspaceClose, s.Close)
	rpc.Register(router, rpc.MethodWorkspaceRefreshPullRequest, s.RefreshPullRequest)
	rpc.Register(router, rpc.MethodWorkspaceListPullRequests, s.ListPullRequests)
	rpc.Register(router, rpc.MethodWorkspaceWatchPullRequest, s.WatchPullRequest)
	rpc.Register(router, rpc.MethodWorkspaceUnwatchPullRequest, s.UnwatchPullRequest)
	rpc.Register(router, rpc.MethodWorkspaceListTrackedPullRequests, s.ListTrackedPullRequests)
	rpc.Register(router, rpc.MethodWorkspaceReadPullRequestFeedback, s.ReadPullRequestFeedback)
	rpc.Register(router, rpc.MethodWorkspaceSetActive, onTerminals(s, (*term.Manager).SetActiveWorkspace))
	rpc.Register(router, rpc.MethodWorkspaceRename, s.Rename)
	rpc.Register(router, rpc.MethodWorkspaceUpdate, s.Update)
	rpc.Register(router, rpc.MethodWorkspaceHealth, s.Health)
	rpc.RegisterNoParams(router, rpc.MethodWorkspaceListLocalFolders, s.ListLocalFolders)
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

// RefreshPullRequest refreshes the pull request of a workspace given by id or
// worktree path and answers the refreshed workspace.
func (s *Service) RefreshPullRequest(
	_ context.Context,
	req workspace.RefreshPullRequestRequest,
) (workspace.Workspace, error) {
	workspaceID := req.WorkspaceID
	workspacePath := req.Path
	if workspaceID == "" && workspacePath == "" {
		return workspace.Workspace{}, rpc.NewError(rpc.CodeInvalidParams, "workspaceId or path is required")
	}

	ws, err := func() (workspace.Workspace, error) {
		if workspaceID != "" {
			return s.GetWorkspace(workspaceID)
		}
		resolvedWorkspace, ok := s.deps.Registry.GetByPath(workspacePath)
		if !ok {
			return workspace.Workspace{}, rpc.NewError(rpc.CodeNotFound, "workspace not found")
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
	if req.WorkspaceID == "" || name == "" {
		return rpc.WorkspaceRenameResult{}, rpc.NewError(rpc.CodeInvalidParams, "workspaceId and name are required")
	}
	if s.deps.WorkspaceStore == nil {
		return rpc.WorkspaceRenameResult{}, notFound()
	}
	if err := s.deps.WorkspaceStore.Update(ctx, req.WorkspaceID, workspace.RecordUpdate{Name: &name}); err != nil {
		if errors.Is(err, workspace.ErrNotFound) {
			return rpc.WorkspaceRenameResult{}, notFound()
		}
		return rpc.WorkspaceRenameResult{}, fmt.Errorf("rename workspace: %w", err)
	}
	return rpc.WorkspaceRenameResult{Renamed: true}, nil
}

// Update stores a workspace's name and a local folder's icon and color.
func (s *Service) Update(ctx context.Context, req rpc.WorkspaceUpdateParams) (rpc.WorkspaceUpdateResult, error) {
	update, err := workspaceUpdate(req)
	if err != nil {
		return rpc.WorkspaceUpdateResult{}, err
	}
	if s.deps.WorkspaceStore == nil {
		return rpc.WorkspaceUpdateResult{}, notFound()
	}
	if err := s.deps.WorkspaceStore.Update(ctx, req.WorkspaceID, update); err != nil {
		if errors.Is(err, workspace.ErrNotFound) {
			return rpc.WorkspaceUpdateResult{}, notFound()
		}
		return rpc.WorkspaceUpdateResult{}, fmt.Errorf("update workspace: %w", err)
	}
	return rpc.WorkspaceUpdateResult{Updated: true}, nil
}

// workspaceUpdate checks the params of workspace.update and trims each value.
func workspaceUpdate(req rpc.WorkspaceUpdateParams) (workspace.RecordUpdate, error) {
	trim := func(value *string) *string {
		if value == nil {
			return nil
		}
		trimmed := strings.TrimSpace(*value)
		return &trimmed
	}
	update := workspace.RecordUpdate{Name: trim(req.Name), Icon: trim(req.Icon), Color: trim(req.Color)}
	if req.WorkspaceID == "" {
		return update, rpc.NewError(rpc.CodeInvalidParams, "workspaceId is required")
	}
	if update.Name != nil && *update.Name == "" {
		return update, rpc.NewError(rpc.CodeInvalidParams, "name must not be blank")
	}
	return update, nil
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
