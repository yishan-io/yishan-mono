package project

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"

	"github.com/google/uuid"
)

// CreateResult holds the project that was created, or the local folder when the
// path is not a git repository.
type CreateResult struct {
	Project *WithWorkspaces   `json:"project,omitempty"`
	Folder  *workspace.Record `json:"folder,omitempty"`
}

// Create creates a project from a local checkout or a repository URL and opens
// its primary workspace. A local path without git becomes a local folder.
func (s *Service) Create(ctx context.Context, req rpc.ProjectCreateParams) (CreateResult, error) {
	if s.deps.Store == nil {
		return CreateResult{}, fmt.Errorf("project storage is not available")
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.OrganizationID == "" || req.Name == "" {
		return CreateResult{}, invalidParams("organizationId and name are required")
	}
	s.checkoutMu.Lock()
	defer s.checkoutMu.Unlock()
	if req.LocalPath == "" {
		return s.createProject(ctx, req)
	}
	checkout, err := s.deps.Checkouts.InspectCheckout(ctx, req.LocalPath)
	if err != nil {
		return CreateResult{}, err
	}
	if !checkout.IsGitRepository {
		folder, err := s.deps.Checkouts.CreateFolder(ctx, req.OrganizationID, req.Name, checkout.Path)
		if err != nil {
			return CreateResult{}, err
		}
		return CreateResult{Folder: &folder}, nil
	}
	if err := s.deps.Checkouts.CheckPathFree(ctx, checkout.Path, ""); err != nil {
		return CreateResult{}, err
	}
	req.LocalPath, req.RepoURL = checkout.Path, checkout.RemoteURL
	return s.createProject(ctx, req)
}

func (s *Service) createProject(ctx context.Context, req rpc.ProjectCreateParams) (CreateResult, error) {
	project, err := buildNewProject(req)
	if err != nil {
		return CreateResult{}, err
	}
	var primary *PrimaryWorkspaceInput
	if req.LocalPath != "" {
		input := s.newPrimary(req.LocalPath)
		primary = &input
	}
	if err := s.deps.Store.Create(ctx, project, primary); err != nil {
		return CreateResult{}, mapStoreError(err, project.ID)
	}
	created, err := s.loadWithWorkspaces(ctx, project.ID)
	if err != nil {
		return CreateResult{}, err
	}
	if primary != nil {
		s.openPrimary(created.Workspaces)
		if created.ContextEnabled {
			s.deps.Checkouts.SyncContextLinks(created.Project, created.Workspaces)
		}
	}
	return CreateResult{Project: &created}, nil
}

func buildNewProject(req rpc.ProjectCreateParams) (Project, error) {
	prefix := strings.TrimSpace(req.TaskPrefix)
	if err := validateTaskPrefix(prefix); err != nil {
		return Project{}, invalidParams(err.Error())
	}
	project := Project{
		ID: uuid.Must(uuid.NewV7()).String(), OrganizationID: req.OrganizationID, Name: req.Name, TaskPrefix: &prefix,
		Icon: req.Icon, Color: req.Color, ContextEnabled: true,
		Commands: []Command{},
	}
	if req.ContextEnabled != nil {
		project.ContextEnabled = *req.ContextEnabled
	}
	if err := applySource(&project, req); err != nil {
		return Project{}, err
	}
	return project, nil
}

// applySource derives source type and repository identity: a repository URL
// makes a git project, a local checkout without one is keyed by its own ID.
// A project has one of the two.
func applySource(project *Project, req rpc.ProjectCreateParams) error {
	repoURL := strings.TrimSpace(req.RepoURL)
	switch {
	case repoURL != "":
		source, err := inferRepoSource(repoURL)
		if err != nil {
			return invalidParams(err.Error())
		}
		project.SourceType, project.RepoURL = "git", &repoURL
		project.RepoProvider, project.RepoKey = &source.Provider, &source.Key
	case req.LocalPath != "":
		project.SourceType, project.RepoKey = "git-local", &project.ID
	default:
		return invalidParams("a project needs a local path or a repository URL")
	}
	return nil
}

// Update applies configuration changes and an optional primary path move, and
// brings the open workspace and the context links in line with them.
func (s *Service) Update(ctx context.Context, req rpc.ProjectUpdateParams) (WithWorkspaces, error) {
	s.checkoutMu.Lock()
	defer s.checkoutMu.Unlock()
	project, err := s.ownedProject(ctx, req.OrganizationID, req.ProjectID)
	if err != nil {
		return WithWorkspaces{}, err
	}
	update, err := buildProjectUpdate(req)
	if err != nil {
		return WithWorkspaces{}, err
	}
	newPath, err := s.resolveMove(ctx, project, req.LocalPath)
	if err != nil {
		return WithWorkspaces{}, err
	}
	if _, err := s.deps.Store.Update(ctx, project.ID, update); err != nil {
		return WithWorkspaces{}, mapStoreError(err, project.ID)
	}
	if newPath != "" {
		if err := s.movePrimary(ctx, project, newPath); err != nil {
			return WithWorkspaces{}, err
		}
	}
	updated, err := s.loadWithWorkspaces(ctx, project.ID)
	if err != nil {
		return WithWorkspaces{}, err
	}
	isMoved := newPath != ""
	if isMoved {
		s.openPrimary(updated.Workspaces)
	}
	if updated.ContextEnabled != project.ContextEnabled || (isMoved && updated.ContextEnabled) {
		s.deps.Checkouts.SyncContextLinks(updated.Project, updated.Workspaces)
	}
	// Load again: a moved workspace may have left the error state.
	return s.loadWithWorkspaces(ctx, project.ID)
}

func buildProjectUpdate(req rpc.ProjectUpdateParams) (Update, error) {
	update := Update{
		Icon: req.Icon, Color: req.Color, SetupScript: req.SetupScript, PostScript: req.PostScript,
		ContextEnabled: req.ContextEnabled, Hidden: req.Hidden,
	}
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" {
			return Update{}, invalidParams("project name cannot be empty")
		}
		update.Name = &name
	}
	if req.Commands != nil {
		commands := make([]Command, 0, len(*req.Commands))
		for _, command := range *req.Commands {
			if strings.TrimSpace(command.Name) == "" || strings.TrimSpace(command.Command) == "" {
				return Update{}, invalidParams("project commands need a name and a command")
			}
			commands = append(
				commands,
				Command{
					Name:    strings.TrimSpace(command.Name),
					Command: strings.TrimSpace(command.Command),
				},
			)
		}
		update.Commands = &commands
	}
	return update, nil
}

// PromoteGit turns a git-local project into a git project once its checkout
// has an origin remote.
func (s *Service) PromoteGit(ctx context.Context, req rpc.ProjectPromoteGitParams) (Project, error) {
	project, err := s.ownedProject(ctx, req.OrganizationID, req.ProjectID)
	if err != nil {
		return Project{}, err
	}
	if project.SourceType != "git-local" {
		return Project{}, invalidParams("only git-local projects can be promoted")
	}
	remoteURL := req.RemoteURL
	source, err := inferRepoSource(remoteURL)
	if err != nil {
		return Project{}, invalidParams(err.Error())
	}
	sourceType := "git"
	update := Update{
		SourceType:   &sourceType,
		RepoURL:      &remoteURL,
		RepoProvider: &source.Provider,
		RepoKey:      &source.Key,
	}
	updated, err := s.deps.Store.Update(ctx, project.ID, update)
	if err != nil {
		return Project{}, mapStoreError(err, project.ID)
	}
	return updated, nil
}

// EnsureTaskPrefix assigns a legacy project's task prefix locally.
func (s *Service) EnsureTaskPrefix(ctx context.Context, req rpc.ProjectRefParams) (Project, error) {
	project, err := s.ownedProject(ctx, req.OrganizationID, req.ProjectID)
	if err != nil {
		return Project{}, err
	}
	return s.ensureTaskPrefix(ctx, project)
}

// ownedProject loads a project and checks it belongs to organizationID.
func (s *Service) ownedProject(ctx context.Context, organizationID string, projectID string) (Project, error) {
	if projectID == "" || s.deps.Store == nil {
		return Project{}, invalidParams("projectId is required")
	}
	project, err := s.deps.Store.Get(ctx, projectID)
	if err != nil {
		return Project{}, mapStoreError(err, projectID)
	}
	if organizationID != "" && project.OrganizationID != organizationID {
		return Project{}, projectNotFound(projectID)
	}
	return project, nil
}

func (s *Service) loadWithWorkspaces(ctx context.Context, projectID string) (WithWorkspaces, error) {
	project, err := s.deps.Store.Get(ctx, projectID)
	if err != nil {
		return WithWorkspaces{}, mapStoreError(err, projectID)
	}
	return s.withWorkspaces(ctx, project)
}

// Reorder stores the organization's project order.
func (s *Service) Reorder(ctx context.Context, req rpc.ProjectReorderParams) (rpc.OKResult, error) {
	organizationID := req.OrganizationID
	if organizationID == "" || s.deps.Store == nil {
		return rpc.OKResult{}, invalidParams("organizationId is required")
	}
	if err := s.deps.Store.Reorder(ctx, organizationID, req.ProjectIDs); err != nil {
		return rpc.OKResult{}, fmt.Errorf("reorder projects: %w", err)
	}
	return rpc.OKResult{OK: true}, nil
}

// ReorderWorkspaces stores the order of the listed workspaces within their
// project or folder group.
func (s *Service) ReorderWorkspaces(ctx context.Context, req rpc.ProjectReorderWorkspacesParams) (rpc.OKResult, error) {
	if s.deps.Store == nil {
		return rpc.OKResult{}, invalidParams("no local database")
	}
	if err := s.deps.Store.ReorderWorkspaces(ctx, req.WorkspaceIDs); err != nil {
		return rpc.OKResult{}, fmt.Errorf("reorder workspaces: %w", err)
	}
	return rpc.OKResult{OK: true}, nil
}
