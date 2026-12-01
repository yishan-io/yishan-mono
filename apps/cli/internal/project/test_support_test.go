package project_test

import (
	"database/sql"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/platform/sqlite"
)

// newLocalTestService builds a project service on a migrated temp database.
func newLocalTestService(t *testing.T) (*project.Service, *sql.DB) {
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
			Store:          projectstore.NewProjectStore(database),
			ListWorkspaces: workspacestore.NewWorkspaceStore(database).ListLiveByProject,
			NodeID:         "node-1",
		},
	), database
}
