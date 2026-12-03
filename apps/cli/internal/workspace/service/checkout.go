package service

import (
	"context"
	"fmt"
	"os"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

// The methods below implement project.Checkouts.
var _ project.Checkouts = (*Service)(nil)

// InspectCheckout resolves path and reports its git state.
func (s *Service) InspectCheckout(ctx context.Context, path string) (project.Checkout, error) {
	resolvedPath, err := validateLocalPath(path)
	if err != nil {
		return project.Checkout{}, err
	}
	inspect, err := s.inspectLocalPath(ctx, resolvedPath)
	if err != nil {
		return project.Checkout{}, fmt.Errorf("inspect %q: %w", resolvedPath, err)
	}
	return project.Checkout{
		Path: resolvedPath, IsGitRepository: inspect.IsGitRepository,
		RepositoryRoot: canonicalizeOptionalPath(inspect.RepositoryRoot), RemoteURL: inspect.RemoteURL,
	}, nil
}

func (s *Service) inspectLocalPath(ctx context.Context, path string) (git.InspectResult, error) {
	if s.deps.InspectLocalPath != nil {
		return s.deps.InspectLocalPath(ctx, path)
	}
	return s.deps.Git.Inspect(ctx, path)
}

// canonicalizeOptionalPath keeps an empty path empty.
func canonicalizeOptionalPath(path string) string {
	if path == "" {
		return ""
	}
	return canonicalizeWorkspacePath(path)
}

// validateLocalPath resolves a user-supplied path to an existing directory.
func validateLocalPath(rawPath string) (string, error) {
	if rawPath == "" {
		return "", rpc.NewError(rpc.CodeInvalidParams, "path is required")
	}
	resolvedPath := canonicalizeWorkspacePath(rawPath)
	info, err := os.Stat(resolvedPath)
	if err != nil {
		return "", rpc.NewError(rpc.CodeInvalidParams, "path does not exist: "+resolvedPath)
	}
	if !info.IsDir() {
		return "", rpc.NewError(rpc.CodeInvalidParams, "path is not a directory: "+resolvedPath)
	}
	return resolvedPath, nil
}

// CheckPathFree rejects a path used by a live workspace other than workspaceID.
func (s *Service) CheckPathFree(ctx context.Context, path string, workspaceID string) error {
	if s.deps.WorkspaceStore == nil {
		return errLocalDatabase()
	}
	records, err := s.deps.WorkspaceStore.List(ctx)
	if err != nil {
		return fmt.Errorf("list workspace paths: %w", err)
	}
	for _, record := range records {
		if record.ID == workspaceID || record.LocalPath == "" || !isLiveWorkspaceStatus(record.Status) {
			continue
		}
		if canonicalizeWorkspacePath(record.LocalPath) == path {
			return pathExistsError(path)
		}
	}
	return nil
}

// CreateFolder stores and opens a local folder workspace.
func (s *Service) CreateFolder(
	ctx context.Context, organizationID string, name string, path string,
) (workspace.Record, error) {
	if err := s.CheckPathFree(ctx, path, ""); err != nil {
		return workspace.Record{}, err
	}
	created, err := s.deps.WorkspaceStore.CreateFolder(ctx, workspacestore.FolderInput{
		LocalPath: path, NodeID: s.deps.NodeID, Name: name, OrganizationID: organizationID,
	})
	if err != nil {
		if isFolderPathUniqueViolation(err) {
			return workspace.Record{}, pathExistsError(path)
		}
		return workspace.Record{}, err
	}
	stored, err := s.deps.WorkspaceStore.Get(ctx, created.ID)
	if err != nil {
		return workspace.Record{}, err
	}
	s.openRecord(stored)
	return s.deps.Registry.ApplyRuntime([]workspace.Record{stored})[0], nil
}

// OpenPrimary opens a primary workspace, or moves the open one to its new path.
func (s *Service) OpenPrimary(record workspace.Record) {
	existing, isOpen := s.deps.Registry.Get(record.ID)
	if isOpen && existing.Path != canonicalizeWorkspacePath(record.LocalPath) {
		s.unwatch(existing.Path)
		s.stopTracking(existing.ID)
	}
	s.openRecord(record)
}

// openRecord registers a stored workspace and starts watching it.
func (s *Service) openRecord(record workspace.Record) {
	opened := s.registerOpenWorkspace(workspace.OpenRequest{
		ID: record.ID, Path: record.LocalPath, OrgID: record.OrganizationID,
		ProjectID: record.ProjectID, Kind: record.Kind,
	}, canonicalizeWorkspacePath(record.LocalPath))
	if err := s.WatchAndTrack(opened); err != nil {
		log.Warn().Err(err).Str("workspaceId", opened.ID).Msg("failed to watch opened workspace")
	}
	if s.deps.TokenUsage != nil {
		s.deps.TokenUsage.RequestRecentRecoveryScan("workspace.open")
	}
}

// ReleasePrimary closes an open primary workspace whose row is gone.
func (s *Service) ReleasePrimary(workspaceID string) {
	ws, isOpen := s.deps.Registry.Get(workspaceID)
	if !isOpen {
		return
	}
	s.deps.Terminals.StopAllForWorkspace(workspaceID)
	s.unwatch(ws.Path)
	s.stopTracking(workspaceID)
	s.deps.Registry.Remove(workspaceID)
	s.clearAgentUsage(workspaceID)
	if s.deps.WorkspaceAvailabilityChanged != nil {
		s.deps.WorkspaceAvailabilityChanged()
	}
}

// SyncContextLinks adds or removes the context link in the project's
// workspaces. A failure is logged: it does not undo the project change.
func (s *Service) SyncContextLinks(owner project.Project, workspaces []workspace.Record) {
	request := contextlink.SyncRequest{
		ProjectID: owner.ID, NonGit: owner.SourceType == "unknown", Enabled: owner.ContextEnabled,
	}
	if owner.RepoKey != nil {
		request.RepoKey = *owner.RepoKey
	}
	for _, record := range workspaces {
		if record.LocalPath != "" {
			request.WorktreePaths = append(request.WorktreePaths, record.LocalPath)
		}
	}
	result, err := contextlink.Sync(request)
	if err != nil {
		log.Warn().Err(err).Str("projectId", owner.ID).Msg("failed to sync context links")
		return
	}
	for path, message := range result.Errors {
		log.Warn().Str("projectId", owner.ID).Str("path", path).Str("error", message).Msg("failed to sync context link")
	}
}
