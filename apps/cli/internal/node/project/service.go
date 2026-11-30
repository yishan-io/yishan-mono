// Package project is the Node application service for the project.* RPC
// namespace. Projects are daemon-owned and per node: the local SQLite row is
// the only copy. api-service is read once per organization to import the
// projects that existed there before. It receives a small dependency set and
// never imports the composition root or the daemon.
package project

import (
	"context"
	"database/sql"
	"fmt"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
)

// Deps are the explicit dependencies of the project application service.
type Deps struct {
	// Database holds the local projects and workspaces tables.
	Database *sql.DB
	// NodeID identifies this daemon; primary workspaces are recorded per node.
	NodeID string
}

// Service implements the project.* RPC namespace.
type Service struct {
	deps Deps
}

// NewService builds the project application service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps}
}

// ProjectWithWorkspaces is the project + live workspaces shape returned by
// project.listWithWorkspaces and the project mutations.
type ProjectWithWorkspaces struct {
	sqlite.Project
	Workspaces []sqlite.Workspace `json:"workspaces"`
}

func (s *Service) store() *sqlite.ProjectStore {
	return sqlite.NewProjectStore(s.deps.Database)
}

// List returns the organization's local projects.
func (s *Service) List(ctx context.Context, req rpc.ProjectListParams) ([]sqlite.Project, error) {
	if s.deps.Database == nil {
		return []sqlite.Project{}, nil
	}
	projects, err := s.store().ListByOrganization(ctx, req.OrganizationID)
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
) ([]ProjectWithWorkspaces, error) {
	if s.deps.Database == nil {
		return []ProjectWithWorkspaces{}, nil
	}
	projects, err := s.store().ListByOrganization(ctx, req.OrganizationID)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	results := make([]ProjectWithWorkspaces, 0, len(projects))
	for _, project := range projects {
		withWorkspaces, err := s.withWorkspaces(ctx, project)
		if err != nil {
			return nil, err
		}
		results = append(results, withWorkspaces)
	}
	return results, nil
}

func (s *Service) withWorkspaces(ctx context.Context, project sqlite.Project) (ProjectWithWorkspaces, error) {
	workspaces, err := sqlite.NewWorkspaceStore(s.deps.Database).ListLiveByProject(ctx, project.ID)
	if err != nil {
		return ProjectWithWorkspaces{}, fmt.Errorf("list workspaces for project %q: %w", project.ID, err)
	}
	return ProjectWithWorkspaces{Project: project, Workspaces: workspaces}, nil
}

// Project returns one local project (used by the workspace and Local
// Task services).
func (s *Service) Project(ctx context.Context, projectID string) (sqlite.Project, bool, error) {
	if s.deps.Database == nil {
		return sqlite.Project{}, false, nil
	}
	project, err := s.store().Get(ctx, projectID)
	if err != nil {
		if isNotFound(err) {
			return sqlite.Project{}, false, nil
		}
		return sqlite.Project{}, false, err
	}
	return project, true, nil
}

// Register registers the project.* methods. Every method has real logic
// (storage guard, ownership check, input trimming, error mapping), so each
// stays a Service method.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodProjectList, s.List)
	rpc.Register(router, rpc.MethodProjectListWithWkspaces, s.ListWithWorkspaces)
	rpc.Register(router, rpc.MethodProjectCreate, s.Create)
	rpc.Register(router, rpc.MethodProjectUpdate, s.Update)
	rpc.Register(router, rpc.MethodProjectDelete, s.Delete)
	rpc.Register(router, rpc.MethodProjectPromoteGit, s.PromoteGit)
	rpc.Register(router, rpc.MethodProjectEnsureTaskPrefix, s.EnsureTaskPrefix)
	rpc.Register(router, rpc.MethodProjectReorder, s.Reorder)
	rpc.Register(router, rpc.MethodProjectReorderWkspaces, s.ReorderWorkspaces)
}
