// Package project owns local projects and their RPC methods.
package project

import (
	"context"
	"fmt"
	"sync"
	"yishan/apps/cli/internal/workspace"

	"yishan/apps/cli/internal/rpc"
)

// Store persists project records and mutations that include their workspaces.
type Store interface {
	Create(ctx context.Context, project Project, primary *PrimaryWorkspaceInput) error
	Get(ctx context.Context, projectID string) (Project, error)
	ListByOrganization(ctx context.Context, organizationID string) ([]Project, error)
	Reorder(ctx context.Context, organizationID string, projectIDs []string) error
	ReorderWorkspaces(ctx context.Context, workspaceIDs []string) error
	Update(ctx context.Context, projectID string, update Update) (Project, error)
	Delete(ctx context.Context, projectID string) error
	SetPrimaryWorkspace(ctx context.Context, project Project, primary PrimaryWorkspaceInput) error
}

// Deps are the explicit dependencies of the project application service.
type Deps struct {
	Store          Store
	ListWorkspaces func(ctx context.Context, projectID string) ([]workspace.Record, error)
	// NodeID identifies this daemon; primary workspaces are recorded per node.
	NodeID string
	// Checkouts is attached after the workspace service is composed.
	Checkouts Checkouts
}

// Service implements the project.* RPC namespace.
type Service struct {
	deps Deps
	// checkoutMu makes the path checks and the writes that follow them atomic.
	checkoutMu sync.Mutex
}

// NewService builds the project application service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps}
}

// WithWorkspaces is the project + live workspaces shape returned by
// project.listWithWorkspaces and the project mutations.
type WithWorkspaces struct {
	Project
	Workspaces []workspace.Record `json:"workspaces"`
}

// List returns the organization's local projects.
func (s *Service) List(ctx context.Context, req rpc.ProjectListParams) ([]Project, error) {
	if s.deps.Store == nil {
		return []Project{}, nil
	}
	projects, err := s.deps.Store.ListByOrganization(ctx, req.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	return projects, nil
}

// ListWithWorkspaces returns the organization's local projects with this
// host's live workspaces.
func (s *Service) ListWithWorkspaces(
	ctx context.Context,
	req rpc.ProjectListWithWorkspacesParams,
) ([]WithWorkspaces, error) {
	if s.deps.Store == nil {
		return []WithWorkspaces{}, nil
	}
	projects, err := s.deps.Store.ListByOrganization(ctx, req.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	results := make([]WithWorkspaces, 0, len(projects))
	for _, project := range projects {
		withWorkspaces, err := s.withWorkspaces(ctx, project)
		if err != nil {
			return nil, err
		}
		results = append(results, withWorkspaces)
	}
	return results, nil
}

func (s *Service) withWorkspaces(ctx context.Context, project Project) (WithWorkspaces, error) {
	workspaces, err := s.deps.ListWorkspaces(ctx, project.ID)
	if err != nil {
		return WithWorkspaces{}, fmt.Errorf("list workspaces for project %q: %w", project.ID, err)
	}
	return WithWorkspaces{Project: project, Workspaces: workspaces}, nil
}

// Project returns one local project (used by the workspace and Local
// Task services).
func (s *Service) Project(ctx context.Context, projectID string) (Project, bool, error) {
	if s.deps.Store == nil {
		return Project{}, false, nil
	}
	project, err := s.deps.Store.Get(ctx, projectID)
	if err != nil {
		if isNotFound(err) {
			return Project{}, false, nil
		}
		return Project{}, false, err
	}
	return project, true, nil
}
