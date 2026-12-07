package service

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"

	"github.com/rs/zerolog/log"
)

// HydrateFromDB restores locally active workspaces from durable storage.
// A workspace whose worktree is missing or otherwise cannot be opened is
// registered as error instead of aborting the whole hydration, so daemon
// bootstrap never fails because of one broken workspace.
func (s *Service) Hydrate(ctx context.Context) error {
	if s.deps.WorkspaceStore == nil {
		return nil
	}
	workspaces, err := s.deps.WorkspaceStore.List(ctx)
	if err != nil {
		return fmt.Errorf("list persisted workspaces: %w", err)
	}
	for _, storedWorkspace := range workspaces {
		if !isLiveWorkspaceStatus(storedWorkspace.Status) {
			continue
		}
		// A provisioning row has no worktree yet (create is in flight, or the
		// daemon stopped mid-create): a missing path is expected then, not an
		// error. Skip it so it is never opened and marked error/path-missing;
		// the create goroutine (or a later recovery pass) owns it.
		if storedWorkspace.Status == workspace.StatusProvisioning {
			continue
		}
		if err := s.hydrate(storedWorkspace); err != nil {
			log.Warn().Err(err).Str("workspaceId", storedWorkspace.ID).Msg("skipping workspace restore")
			// Any open failure (missing path, path replaced by a file,
			// permissions, ...) leaves the workspace unusable: register it as
			// error so the UI offers close-only and it stays closable.
			s.registerErrorWorkspace(storedWorkspace, workspace.HealthPathMissing)
			continue
		}
		if err := s.hydratePullRequest(ctx, storedWorkspace.ID); err != nil {
			log.Warn().Err(err).Str("workspaceId", storedWorkspace.ID).Msg("skipping PR hydration for workspace")
		}
	}
	return nil
}

// registerErrorWorkspace registers or updates an in-memory workspace as error
// with the given health detail. Used when a persisted workspace cannot be
// opened (missing path).
func (s *Service) registerErrorWorkspace(storedWorkspace workspace.Record, health workspace.Health) {
	ws, ok := s.deps.Registry.Get(storedWorkspace.ID)
	if !ok {
		ws = workspace.Workspace{
			ID:        storedWorkspace.ID,
			Path:      canonicalizeWorkspacePath(storedWorkspace.LocalPath),
			ProjectID: storedWorkspace.ProjectID,
			Kind:      storedWorkspace.Kind,
		}
	}
	ws.State = workspace.StateError
	ws.Health = health
	s.deps.Registry.Open(ws)
}

// canonicalizeWorkspacePath resolves a workspace path to its canonical form.
// Abs errors cannot realistically occur and fall back to the cleaned input.
func canonicalizeWorkspacePath(path string) string {
	absolutePath, err := filepath.Abs(path)
	if err != nil {
		return filepath.Clean(path)
	}
	resolvedPath, err := filepath.EvalSymlinks(absolutePath)
	if err == nil {
		return resolvedPath
	}
	return filepath.Clean(absolutePath)
}

func (s *Service) hydrate(storedWorkspace workspace.Record) error {
	_, err := s.Open(workspace.OpenRequest{
		ID:        storedWorkspace.ID,
		Path:      storedWorkspace.LocalPath,
		ProjectID: storedWorkspace.ProjectID,
		Kind:      storedWorkspace.Kind,
	})
	if err != nil {
		return fmt.Errorf("restore workspace %q: %w", storedWorkspace.ID, err)
	}
	return nil
}

func (s *Service) hydratePullRequest(ctx context.Context, workspaceID string) error {
	if s.deps.PullRequestStore == nil {
		return nil
	}
	pullRequests, err := s.deps.PullRequestStore.ListPRsByWorkspace(ctx, workspaceID)
	if err != nil {
		return fmt.Errorf("list persisted pull requests: %w", err)
	}
	// The registry holds the branch pull request; pull requests an agent or
	// the user registered go back to the tracker.
	isBranchRestored := false
	for _, persisted := range pullRequests {
		if persisted.UntrackedAt != nil {
			continue
		}
		isBranch := persisted.Source == workspace.PullRequestSourceBranch
		if isBranch && (isBranchRestored || persisted.ResolvedAt != nil) {
			continue
		}
		pullRequest, err := parsePersistedPullRequest(persisted)
		if err != nil {
			return err
		}
		if isBranch {
			if err := s.deps.Registry.SetPullRequest(workspaceID, pullRequest); err != nil {
				return err
			}
			isBranchRestored = true
			continue
		}
		s.restoreRegisteredPullRequest(workspaceID, persisted, pullRequest)
	}
	return nil
}

// restoreRegisteredPullRequest hands a registered pull request back to the
// tracker, which untracks it once it has been finished long enough.
func (s *Service) restoreRegisteredPullRequest(
	workspaceID string, persisted workspace.PullRequestHistory, pullRequest *workspace.PullRequest,
) {
	if s.deps.PRTracker == nil {
		return
	}
	entry := workspace.TrackedPullRequest{PullRequest: *pullRequest, Source: persisted.Source}
	if persisted.OriginTabID != nil {
		entry.OriginTabID = *persisted.OriginTabID
	}
	if persisted.OriginSessionID != nil {
		entry.OriginSessionID = *persisted.OriginSessionID
	}
	s.deps.PRTracker.Restore(workspaceID, entry, parseStoredTime(persisted.ResolvedAt))
}

// parseStoredTime reads a stored timestamp, RFC 3339 or SQLite's
// datetime('now'); nil or unreadable is the zero time.
func parseStoredTime(value *string) time.Time {
	if value == nil {
		return time.Time{}
	}
	for _, layout := range []string{time.RFC3339Nano, time.DateTime} {
		if parsed, err := time.Parse(layout, *value); err == nil {
			return parsed
		}
	}
	return time.Time{}
}

func parsePersistedPullRequest(
	persistedPullRequest workspace.PullRequestHistory,
) (*workspace.PullRequest, error) {
	pullRequest := &workspace.PullRequest{}
	if persistedPullRequest.Metadata != nil {
		if err := json.Unmarshal([]byte(*persistedPullRequest.Metadata), pullRequest); err != nil {
			return nil, fmt.Errorf("parse persisted pull request metadata: %w", err)
		}
	}
	if pullRequest.Title == "" && persistedPullRequest.Title != nil {
		pullRequest.Title = *persistedPullRequest.Title
	}
	if pullRequest.URL == "" && persistedPullRequest.URL != nil {
		pullRequest.URL = *persistedPullRequest.URL
	}
	if pullRequest.NameWithOwner == "" {
		pullRequest.NameWithOwner = persistedPullRequest.NameWithOwner
	}
	return pullRequest, nil
}

func isLiveWorkspaceStatus(status workspace.Status) bool {
	return status == workspace.StatusActive || status == workspace.StatusProvisioning
}

// OpenWorkspace opens an instance in the registry: it canonicalizes the path,
// validates it is a directory, ensures the context-link git exclude, and lets
// the registry preserve runtime fields and replace same-path instances.
func (s *Service) Open(req workspace.OpenRequest) (workspace.Workspace, error) {
	absPath, err := validateWorkspaceOpen(req)
	if err != nil {
		return workspace.Workspace{}, err
	}
	return s.registerOpenWorkspace(req, absPath), nil
}

func validateWorkspaceOpen(req workspace.OpenRequest) (string, error) {
	if req.ID == "" || req.Path == "" {
		return "", rpc.NewError(rpc.CodeInvalidParams, "id and path are required")
	}

	absPath := canonicalizeWorkspacePath(req.Path)

	info, err := os.Stat(absPath)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", rpc.NewError(rpc.CodeInvalidParams, "workspace path must be a directory")
	}

	return absPath, nil
}

func (s *Service) registerOpenWorkspace(req workspace.OpenRequest, absPath string) workspace.Workspace {
	openedWorkspace := s.registerOpenWorkspaceState(req, absPath)
	if s.deps.WorkspaceAvailabilityChanged != nil {
		s.deps.WorkspaceAvailabilityChanged()
	}
	return openedWorkspace
}

// registerOpenWorkspaceState registers without invoking availability callbacks.
func (s *Service) registerOpenWorkspaceState(req workspace.OpenRequest, absPath string) workspace.Workspace {
	contextlink.EnsureGitExclude(absPath, workspace.ContextLinkName())
	return s.deps.Registry.Open(workspace.Workspace{
		ID: req.ID, Path: absPath, ProjectID: req.ProjectID,
		Kind: openWorkspaceKind(req.Kind), State: workspace.StateActive,
	})
}

// openWorkspaceKind preserves the previous behavior for old callers while
// assigning an explicit non-folder kind to their runtime workspaces.
func openWorkspaceKind(kind workspace.Kind) workspace.Kind {
	if kind == workspace.KindFolder {
		return workspace.KindFolder
	}
	if kind == workspace.KindPrimary {
		return workspace.KindPrimary
	}
	return workspace.KindWorktree
}
