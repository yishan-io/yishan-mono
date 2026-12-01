package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"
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
	rpc.Register(router, rpc.MethodWorkspaceSyncContextLink, rpc.WithoutContext(contextlink.SyncContextLink))
	rpc.Register(router, rpc.MethodWorkspaceHealth, s.Health)
	rpc.Register(router, rpc.MethodWorkspaceOpenProject, s.OpenProject)
	rpc.Register(router, rpc.MethodWorkspaceCloseProject, s.CloseProject)
	rpc.Register(router, rpc.MethodWorkspaceImportLocalPath, s.ImportLocalPath)
	rpc.RegisterOptionalParams(router, rpc.MethodWorkspaceListLocalFolders, s.ListLocalFolders)
	rpc.Register(router, rpc.MethodWorkspaceAdoptLocalFolders, s.AdoptLocalFolders)
	rpc.Register(router, rpc.MethodWorkspaceDeleteLocalFolder, s.DeleteLocalFolder)
}
