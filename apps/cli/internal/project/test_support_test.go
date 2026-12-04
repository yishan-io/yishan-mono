package project_test

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/platform/sqlite"
)

// newLocalTestService builds a project service on a migrated temp database.
func newLocalTestService(t *testing.T) (*project.Service, *sql.DB) {
	t.Helper()
	return newTestServiceWithCheckouts(t, &fakeCheckouts{})
}

func newTestServiceWithCheckouts(t *testing.T, checkouts *fakeCheckouts) (*project.Service, *sql.DB) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return project.NewService(
		project.Deps{
			Store:          projectstore.NewProjects(database),
			ListWorkspaces: workspacestore.NewWorkspaces(database).ListLiveByProject,
			NodeID:         "node-1",
			Checkouts:      checkouts,
		},
	), database
}

// fakeCheckouts treats every path as a git checkout root unless told otherwise
// and records what the project service asked for.
type fakeCheckouts struct {
	isFolder  bool
	remoteURL string
	usedPath  string

	opened   []string
	released []string
	synced   []bool
}

func (f *fakeCheckouts) InspectCheckout(_ context.Context, path string) (project.Checkout, error) {
	return project.Checkout{
		Path: path, IsGitRepository: !f.isFolder, RepositoryRoot: path, RemoteURL: f.remoteURL,
	}, nil
}

func (f *fakeCheckouts) CheckPathFree(_ context.Context, path string, _ string) error {
	if path == f.usedPath {
		return errors.New("path is used")
	}
	return nil
}

func (f *fakeCheckouts) CreateFolder(
	_ context.Context, organizationID string, name string, path string,
) (workspace.Record, error) {
	return workspace.Record{
		ID: "folder", OrganizationID: organizationID, Name: name, LocalPath: path, Kind: workspace.KindFolder,
	}, nil
}

func (f *fakeCheckouts) OpenPrimary(record workspace.Record) {
	f.opened = append(f.opened, record.LocalPath)
}

func (f *fakeCheckouts) ReleasePrimary(workspaceID string) {
	f.released = append(f.released, workspaceID)
}

func (f *fakeCheckouts) SyncContextLinks(owner project.Project, _ []workspace.Record) {
	f.synced = append(f.synced, owner.ContextEnabled)
}
