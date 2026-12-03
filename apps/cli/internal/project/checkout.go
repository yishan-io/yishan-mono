package project

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

// Checkout describes a local directory a project or folder can be made from.
type Checkout struct {
	// Path is absolute with symlinks resolved.
	Path            string
	IsGitRepository bool
	// RepositoryRoot is the root of the git checkout that holds Path.
	RepositoryRoot string
	RemoteURL      string
}

// Checkouts is the part of the workspace service that project mutations use
// to act on local directories.
type Checkouts interface {
	// InspectCheckout rejects a path that is not a directory.
	InspectCheckout(ctx context.Context, path string) (Checkout, error)
	// CheckPathFree rejects a path used by a live workspace other than workspaceID.
	CheckPathFree(ctx context.Context, path string, workspaceID string) error
	// CreateFolder stores and opens a local folder workspace.
	CreateFolder(ctx context.Context, organizationID string, name string, path string) (workspace.Record, error)
	// OpenPrimary opens a primary workspace, or moves the open one to its new path.
	OpenPrimary(record workspace.Record)
	// ReleasePrimary closes an open primary workspace whose row is gone.
	ReleasePrimary(workspaceID string)
	// SyncContextLinks adds or removes the context link in the project's workspaces.
	SyncContextLinks(project Project, workspaces []workspace.Record)
}

// SetCheckouts attaches the workspace service, which is built after this one.
func (s *Service) SetCheckouts(checkouts Checkouts) {
	s.deps.Checkouts = checkouts
}

// primary returns this node's primary workspace among the project's workspaces.
func (s *Service) primary(workspaces []workspace.Record) (workspace.Record, bool) {
	for _, record := range workspaces {
		if record.Kind == workspace.KindPrimary && record.NodeID == s.deps.NodeID {
			return record, true
		}
	}
	return workspace.Record{}, false
}

// openPrimary opens the primary workspace at its stored path.
func (s *Service) openPrimary(workspaces []workspace.Record) {
	if record, found := s.primary(workspaces); found {
		s.deps.Checkouts.OpenPrimary(record)
	}
}

// resolveMove returns the checkout root the primary workspace moves to, or ""
// when the requested path is the current one.
func (s *Service) resolveMove(ctx context.Context, project Project, localPath *string) (string, error) {
	if localPath == nil {
		return "", nil
	}
	target := strings.TrimSpace(*localPath)
	workspaces, err := s.deps.ListWorkspaces(ctx, project.ID)
	if err != nil {
		return "", fmt.Errorf("list workspaces for project %q: %w", project.ID, err)
	}
	current, _ := s.primary(workspaces)
	if target == current.LocalPath {
		return "", nil
	}
	if target == "" {
		return "", invalidParams("the project path cannot be empty")
	}
	checkout, err := s.deps.Checkouts.InspectCheckout(ctx, target)
	if err != nil {
		return "", err
	}
	if !checkout.IsGitRepository {
		return "", invalidParams("the project path must be a Git repository")
	}
	if checkout.RepositoryRoot == current.LocalPath {
		return "", nil
	}
	if err := s.deps.Checkouts.CheckPathFree(ctx, checkout.RepositoryRoot, current.ID); err != nil {
		return "", err
	}
	return checkout.RepositoryRoot, nil
}

func (s *Service) movePrimary(ctx context.Context, project Project, localPath string) error {
	if err := s.deps.Store.SetPrimaryWorkspace(ctx, project, s.newPrimary(localPath)); err != nil {
		return fmt.Errorf("move primary workspace: %w", err)
	}
	return nil
}

func (s *Service) newPrimary(localPath string) PrimaryWorkspaceInput {
	return PrimaryWorkspaceInput{
		ID: uuid.Must(uuid.NewV7()).String(), NodeID: s.deps.NodeID, LocalPath: localPath,
	}
}

// Delete removes the project and this node's primary workspace.
func (s *Service) Delete(ctx context.Context, req rpc.ProjectRefParams) (rpc.OKResult, error) {
	project, err := s.ownedProject(ctx, req.OrganizationID, req.ProjectID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	workspaces, err := s.deps.ListWorkspaces(ctx, project.ID)
	if err != nil {
		log.Warn().Err(err).Str("projectId", project.ID).Msg("failed to list the workspaces of a deleted project")
	}
	if err := s.deps.Store.Delete(ctx, project.ID); err != nil {
		return rpc.OKResult{}, mapStoreError(err, project.ID)
	}
	if record, found := s.primary(workspaces); found {
		s.deps.Checkouts.ReleasePrimary(record.ID)
	}
	return rpc.OKResult{OK: true}, nil
}
