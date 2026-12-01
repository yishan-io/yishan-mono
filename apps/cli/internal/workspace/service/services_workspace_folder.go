package service

import (
	"context"
	"errors"
	"os"
	"strings"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func pathExistsError(path string) error {
	return rpc.NewRPCError(rpc.CodeInvalidParams, "a workspace already exists for path: "+path)
}

// errLocalDatabase is the error of a method that needs the local database when
// the daemon runs without one.
func errLocalDatabase() error {
	return rpc.NewRPCError(rpc.CodeServerError, "local database is not configured")
}

// ImportLocalPath classifies and imports one local directory. Git directories
// are returned for backend project creation. Non-git directories are persisted
// as daemon-local folders. Classification happens exactly once per import.
func (s *Service) ImportLocalPath(
	ctx context.Context,
	req rpc.WorkspaceImportLocalPathParams,
) (rpc.WorkspaceImportLocalPathResult, error) {
	if s.deps.Database == nil {
		return rpc.WorkspaceImportLocalPathResult{}, errLocalDatabase()
	}
	resolvedPath, err := s.validateLocalPath(req.Path)
	if err != nil {
		return rpc.WorkspaceImportLocalPathResult{}, err
	}
	inspect, err := s.inspectLocalPath(ctx, resolvedPath)
	if err != nil {
		return rpc.WorkspaceImportLocalPathResult{}, err
	}
	if inspect.IsGitRepository {
		return rpc.WorkspaceImportLocalPathResult{
			Kind: "git", RemoteURL: inspect.RemoteURL, CurrentBranch: inspect.CurrentBranch,
		}, nil
	}
	store := workspacestore.NewWorkspaceStore(s.deps.Database)
	if _, err := store.GetByPath(ctx, resolvedPath); err == nil {
		return rpc.WorkspaceImportLocalPathResult{}, pathExistsError(resolvedPath)
	} else if !errors.Is(err, workspace.ErrWorkspaceNotFound) {
		return rpc.WorkspaceImportLocalPathResult{}, err
	}
	created, err := store.CreateFolder(ctx, workspacestore.FolderWorkspaceInput{
		LocalPath: resolvedPath, NodeID: s.deps.NodeID, Name: req.Name, OrganizationID: req.OrganizationID,
	})
	if err != nil {
		if isFolderPathUniqueViolation(err) {
			return rpc.WorkspaceImportLocalPathResult{}, pathExistsError(resolvedPath)
		}
		return rpc.WorkspaceImportLocalPathResult{}, err
	}
	stored, err := store.Get(ctx, created.ID)
	if err != nil {
		return rpc.WorkspaceImportLocalPathResult{}, err
	}
	return rpc.WorkspaceImportLocalPathResult{Kind: "folder", Folder: &rpc.WorkspaceImportLocalPathFolder{
		ID:        stored.ID,
		LocalPath: stored.LocalPath,
		Name:      stored.Name,
		State:     string(workspace.StateActive),
	}}, nil
}

func (s *Service) inspectLocalPath(ctx context.Context, path string) (git.GitInspectResult, error) {
	if s.deps.InspectLocalPath != nil {
		return s.deps.InspectLocalPath(ctx, path)
	}
	return s.deps.Git.Inspect(ctx, path)
}

// validateLocalPath normalizes the raw folder path and verifies it is an
// existing directory. Git classification belongs to ImportLocalPath so a
// create flow cannot inspect the path more than once.
func (s *Service) validateLocalPath(rawPath string) (string, error) {
	resolvedPath := normalizeWorkspaceOpenProjectPath(rawPath)
	if resolvedPath == "" {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "path is required")
	}
	info, err := os.Stat(resolvedPath)
	if err != nil {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "path does not exist: "+resolvedPath)
	}
	if !info.IsDir() {
		return "", rpc.NewRPCError(rpc.CodeInvalidParams, "path is not a directory: "+resolvedPath)
	}
	return resolvedPath, nil
}

// isFolderPathUniqueViolation reports whether err stems from the partial unique
// index on folder workspace paths (idx_workspaces_local_folder_path). SQLite
// does not name the index in the violation message, so match on the folder-only
// uniqueness column (local_path), which cannot be hit by any other index in the
// folder-create path.
func isFolderPathUniqueViolation(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "unique constraint") && strings.Contains(lower, "local_path")
}

// ListLocalFolders returns the local-only folder workspaces that the daemon
// has persisted, scoped to req.OrganizationID when set (every folder
// otherwise). They are not required to be open in the runtime manager; the
// desktop opens them on demand.
func (s *Service) ListLocalFolders(
	ctx context.Context,
	req rpc.WorkspaceListLocalFoldersParams,
) ([]workspace.Record, error) {
	if s.deps.Database == nil {
		return nil, errLocalDatabase()
	}
	store := workspacestore.NewWorkspaceStore(s.deps.Database)
	if organizationID := strings.TrimSpace(req.OrganizationID); organizationID != "" {
		folders, err := store.ListFoldersByOrganization(ctx, organizationID)
		return s.deps.Registry.ApplyRuntime(folders), err
	}
	folders, err := store.ListFolders(ctx)
	return s.deps.Registry.ApplyRuntime(folders), err
}

// AdoptLocalFolders assigns every unowned legacy folder (created before
// folders were organization-scoped) to req.OrganizationID, persisting the
// change and updating open instances so new usage is attributed to it.
func (s *Service) AdoptLocalFolders(
	ctx context.Context,
	req rpc.WorkspaceAdoptLocalFoldersParams,
) (rpc.WorkspaceAdoptLocalFoldersResult, error) {
	if s.deps.Database == nil {
		return rpc.WorkspaceAdoptLocalFoldersResult{}, errLocalDatabase()
	}
	organizationID := strings.TrimSpace(req.OrganizationID)
	if organizationID == "" {
		err := rpc.NewRPCError(rpc.CodeInvalidParams, "organizationId is required")
		return rpc.WorkspaceAdoptLocalFoldersResult{}, err
	}
	adoptedIDs, err := workspacestore.NewWorkspaceStore(s.deps.Database).AdoptUnownedFolders(ctx, organizationID)
	if err != nil {
		return rpc.WorkspaceAdoptLocalFoldersResult{}, err
	}
	for _, folderID := range adoptedIDs {
		s.deps.Registry.SetOrgID(folderID, organizationID)
	}
	if adoptedIDs == nil {
		adoptedIDs = []string{}
	}
	return rpc.WorkspaceAdoptLocalFoldersResult{AdoptedIDs: adoptedIDs}, nil
}

// WorkspaceDeleteLocalFolder removes a folder workspace row. If the folder
// is currently open in the runtime manager, its terminals are stopped and it is
// unregistered from memory before the row is deleted. Git teardown is not
// performed: folder workspaces are plain directories, not worktrees.
func (s *Service) DeleteLocalFolder(
	ctx context.Context,
	req rpc.WorkspaceDeleteLocalFolderParams,
) (rpc.OKResult, error) {
	if s.deps.Database == nil {
		return rpc.OKResult{}, errLocalDatabase()
	}
	if strings.TrimSpace(req.ID) == "" {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "id is required")
	}
	// If the folder is currently open, stop its terminals and drop it from the
	// manager so no live handle survives deletion. Mirror the workspace-close
	// teardown so no filesystem watcher or pull-request tracker entry leaks and
	// keeps polling a deleted folder.
	if ws, err := s.GetWorkspace(req.ID); err == nil {
		s.deps.Terminals.StopAllForWorkspace(req.ID)
		s.deps.Watchers.Unwatch(ws.Path)
		s.deps.PRTracker.StopTracking(req.ID)
		s.deps.Registry.Remove(req.ID)
	}
	// Mirror the workspace-close teardown: summarize and clear any agent usage
	// recorded against the folder before its row is deleted, so no in-flight
	// usage is lost and no stale usage survives the delete.
	s.summarizeUsedAgents(req.ID, workspace.CloseCommand{WorkspaceID: req.ID})
	s.clearAgentUsage(req.ID)
	if err := workspacestore.NewWorkspaceStore(s.deps.Database).Delete(ctx, req.ID); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}
