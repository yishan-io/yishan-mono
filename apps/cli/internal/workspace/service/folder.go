package service

import (
	"context"
	"errors"
	"fmt"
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

// isFolder reports whether the stored workspace is a local folder.
func (s *Service) isFolder(ctx context.Context, workspaceID string) (bool, error) {
	if s.deps.WorkspaceStore == nil {
		return false, nil
	}
	record, err := s.deps.WorkspaceStore.Get(ctx, workspaceID)
	if errors.Is(err, workspace.ErrNotFound) {
		return false, nil
	}
	return record.Kind == workspace.KindFolder, err
}

// closeFolder stops what runs in a folder and deletes its row, so the path can
// be added again. The directory is left alone: it is not a worktree. A folder
// whose agents do not stop stays open, so the close can be tried again.
func (s *Service) closeFolder(ctx context.Context, workspaceID string) error {
	handle, err := s.beginAgentCleanup(ctx, workspaceID)
	if err != nil {
		s.abortAgentCleanup(handle)
		return fmt.Errorf("stop the agents of a closing folder: %w", err)
	}
	if ws, err := s.GetWorkspace(workspaceID); err == nil {
		s.deps.Terminals.StopAllForWorkspace(workspaceID)
		s.deps.Watchers.Unwatch(ws.Path)
		s.deps.PRTracker.StopTracking(workspaceID)
		s.summarizeUsedAgents(ctx, workspaceID, ws.Path)
		s.deps.Registry.Remove(workspaceID)
	}
	s.clearAgentUsage(workspaceID)
	if err := s.deps.WorkspaceStore.Delete(ctx, workspaceID); err != nil {
		s.abortAgentCleanup(handle)
		return err
	}
	s.commitAgentCleanup(handle)
	return nil
}
