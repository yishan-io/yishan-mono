package service

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func pathExistsError(path string) error {
	return rpc.NewError(rpc.CodeInvalidParams, "a workspace already exists for path: "+path)
}

// errLocalDatabase is the error of a method that needs the local database when
// the daemon runs without one.
func errLocalDatabase() error {
	return rpc.NewError(rpc.CodeServerError, "local database is not configured")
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
	if s.deps.WorkspaceStore == nil {
		return nil, errLocalDatabase()
	}
	store := s.deps.WorkspaceStore
	if organizationID := req.OrganizationID; organizationID != "" {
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
	if s.deps.WorkspaceStore == nil {
		return rpc.WorkspaceAdoptLocalFoldersResult{}, errLocalDatabase()
	}
	organizationID := req.OrganizationID
	if organizationID == "" {
		err := rpc.NewError(rpc.CodeInvalidParams, "organizationId is required")
		return rpc.WorkspaceAdoptLocalFoldersResult{}, err
	}
	adoptedIDs, err := s.deps.WorkspaceStore.AdoptUnownedFolders(ctx, organizationID)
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
	if s.deps.WorkspaceStore == nil {
		return rpc.OKResult{}, errLocalDatabase()
	}
	if req.ID == "" {
		return rpc.OKResult{}, rpc.NewError(rpc.CodeInvalidParams, "id is required")
	}
	// If the folder is currently open, stop its terminals and drop it from the
	// manager so no live handle survives deletion. Mirror the workspace-close
	// teardown so no filesystem watcher or pull-request tracker entry leaks and
	// keeps polling a deleted folder.
	if ws, err := s.GetWorkspace(req.ID); err == nil {
		s.deps.Terminals.StopAllForWorkspace(req.ID)
		s.deps.Watchers.Unwatch(ws.Path)
		s.deps.PRTracker.StopTracking(req.ID)
		s.summarizeUsedAgents(ctx, req.ID, ws.Path)
		s.deps.Registry.Remove(req.ID)
	}
	s.clearAgentUsage(req.ID)
	if err := s.deps.WorkspaceStore.Delete(ctx, req.ID); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}
