package daemon

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	nodeproject "yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
)

func TestLocalTaskCreate_AllocatesProjectAndPersonalKeys(t *testing.T) {
	ctx := context.Background()
	database := openTestDB(t)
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
	service := localtask.NewService(localtask.Deps{
		TaskStore: localtaskstore.NewTasks(database), ProjectResolver: projects, TaskPrefixes: projects,
	})
	projectID, missingID, folderID := "project-1", "deleted-project", "folder-1"
	folderKind := localtask.ProjectKindFolder
	folderName := "Folder"
	cases := []struct {
		request localtask.CreateParams
		want    string
	}{
		{localtask.CreateParams{Title: "a", ProjectID: &projectID}, "PROJ-1"},
		{localtask.CreateParams{Title: "b", ProjectID: &projectID}, "PROJ-2"},
		{localtask.CreateParams{Title: "c"}, "PERS-1"},
		{localtask.CreateParams{Title: "d", ProjectID: &missingID}, "PERS-2"},
		{localtask.CreateParams{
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
