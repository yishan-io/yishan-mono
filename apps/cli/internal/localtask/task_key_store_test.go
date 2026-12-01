package localtask_test

import (
	"context"
	"database/sql"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/platform/sqlite"
	nodeproject "yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
)

func TestService_CreateAllocatesProjectAndPersonalKeysFromStores(t *testing.T) {
	ctx := context.Background()
	database := openKeyTestDB(t)
	prefix := "PROJ"
	if err := projectstore.NewProjects(database).
		Create(ctx, nodeproject.Project{
			ID:             "project-1",
			OrganizationID: "org-1",
			Name:           "Project",
			SourceType:     "unknown",
			TaskPrefix:     &prefix,
		}, nil); err != nil {
		t.Fatalf("seed project: %v", err)
	}
	projects := nodeproject.NewService(nodeproject.Deps{Store: projectstore.NewProjects(database)})
	service := domain.NewService(domain.Deps{
		TaskStore: localtaskstore.NewTasks(database), ProjectResolver: projects, TaskPrefixes: projects,
	})
	projectID, missingID, folderID := "project-1", "deleted-project", "folder-1"
	folderKind := domain.ProjectKindFolder
	folderName := "Folder"
	cases := []struct {
		request domain.CreateParams
		want    string
	}{
		{domain.CreateParams{Title: "a", ProjectID: &projectID}, "PROJ-1"},
		{domain.CreateParams{Title: "b", ProjectID: &projectID}, "PROJ-2"},
		{domain.CreateParams{Title: "c"}, "PERS-1"},
		{domain.CreateParams{Title: "d", ProjectID: &missingID}, "PERS-2"},
		{domain.CreateParams{
			Title: "e", ProjectID: &folderID, ProjectKind: &folderKind, ProjectName: &folderName,
		}, "PERS-3"},
	}
	for _, testCase := range cases {
		created, err := service.Create(ctx, testCase.request)
		if err != nil || created.TaskKey == nil || *created.TaskKey != testCase.want {
			t.Fatalf("create %s: got %v err=%v, want %q", testCase.request.Title, created.TaskKey, err, testCase.want)
		}
	}
}

// openKeyTestDB opens a migrated SQLite database for one test.
func openKeyTestDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return database
}
