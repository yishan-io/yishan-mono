package project

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/rpc"
)

// UpgradeToGit turns a folder project into a git project in place once its
// directory is a git repository. The id and with it the tasks, scheduled jobs,
// memory and primary workspace stay; the primary workspace is opened again as
// a git checkout.
func (s *Service) UpgradeToGit(ctx context.Context, req rpc.ProjectRefParams) (WithWorkspaces, error) {
	s.checkoutMu.Lock()
	defer s.checkoutMu.Unlock()
	project, err := s.storedProject(ctx, req.ProjectID)
	if err != nil {
		return WithWorkspaces{}, err
	}
	if project.IsGit() {
		return WithWorkspaces{}, invalidParams("project is already a Git project")
	}
	update, err := s.gitSourceUpdate(ctx, project)
	if err != nil {
		return WithWorkspaces{}, err
	}
	if _, err := s.deps.Store.Update(ctx, project.ID, update); err != nil {
		return WithWorkspaces{}, mapStoreError(err, project.ID)
	}
	upgraded, err := s.loadWithWorkspaces(ctx, project.ID)
	if err != nil {
		return WithWorkspaces{}, err
	}
	s.openPrimary(upgraded.Workspaces)
	return upgraded, nil
}

// gitSourceUpdate describes the folder project's directory as a git source:
// git with its origin remote, else git-local. The directory must be the root
// of its repository, as a git project's primary checkout is.
func (s *Service) gitSourceUpdate(ctx context.Context, project Project) (Update, error) {
	workspaces, err := s.deps.ListWorkspaces(ctx, project.ID)
	if err != nil {
		return Update{}, fmt.Errorf("list workspaces for project %q: %w", project.ID, err)
	}
	primary, found := s.primary(workspaces)
	if !found {
		return Update{}, invalidParams("the project's folder is not on this machine")
	}
	checkout, err := s.deps.Checkouts.InspectCheckout(ctx, primary.LocalPath)
	if err != nil {
		return Update{}, err
	}
	if !checkout.IsGitRepository {
		return Update{}, invalidParams(fmt.Sprintf(
			"%s is not a Git repository; run git init there first", checkout.Path,
		))
	}
	if checkout.RepositoryRoot != checkout.Path {
		return Update{}, invalidParams(fmt.Sprintf(
			"%s is inside the Git repository at %s; add that repository as a project instead",
			checkout.Path, checkout.RepositoryRoot,
		))
	}
	// Workspaces start their branches from a commit; a fresh repository has none.
	if !checkout.HasCommits {
		return Update{}, invalidParams(fmt.Sprintf(
			"%s has no commits yet; commit once there first", checkout.Path,
		))
	}
	return gitSource(project, checkout.RemoteURL)
}

func gitSource(project Project, remoteURL string) (Update, error) {
	if remoteURL == "" {
		sourceType := SourceGitLocal
		return Update{SourceType: &sourceType, RepoKey: &project.ID}, nil
	}
	source, err := inferRepoSource(remoteURL)
	if err != nil {
		return Update{}, invalidParams(err.Error())
	}
	sourceType := SourceGit
	return Update{
		SourceType: &sourceType, RepoURL: &remoteURL, RepoProvider: &source.Provider, RepoKey: &source.Key,
	}, nil
}
