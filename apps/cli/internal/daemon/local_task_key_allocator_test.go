package daemon

import (
	"context"
	"testing"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	projectstore "yishan/apps/cli/internal/project/store"

	"yishan/apps/cli/internal/localtask"
	nodeproject "yishan/apps/cli/internal/project"
)

func TestLocalKeyAllocator_AllocatesProjectAndPersonalKeys(t *testing.T) {
	ctx := context.Background()
	database := openTestDB(t)
	prefix := "PROJ"
	if err := projectstore.NewProjectStore(database).
		Create(ctx, nodeproject.Project{
			ID:             "project-1",
			OrganizationID: "org-1",
			Name:           "Project",
			SourceType:     "unknown",
			TaskPrefix:     &prefix,
		}, nil); err != nil {
		t.Fatalf("seed project: %v", err)
	}
	allocator := localtask.NewLocalKeyAllocator(
		nodeproject.NewService(nodeproject.Deps{Store: projectstore.NewProjectStore(database)}),
		localtaskstore.NewTaskKeyStore(database),
	)
	projectID, missingID, folderID := "project-1", "deleted-project", "folder-1"
	folderKind := localtask.ProjectKindFolder
	cases := []struct {
		request localtask.KeyAllocationRequest
		want    string
	}{
		{localtask.KeyAllocationRequest{TaskID: "a", ProjectID: &projectID}, "PROJ-1"},
		{localtask.KeyAllocationRequest{TaskID: "b", ProjectID: &projectID}, "PROJ-2"},
		{localtask.KeyAllocationRequest{TaskID: "c"}, "PERS-1"},
		{localtask.KeyAllocationRequest{TaskID: "d", ProjectID: &missingID}, "PERS-2"},
		{localtask.KeyAllocationRequest{TaskID: "e", ProjectID: &folderID, ProjectKind: &folderKind}, "PERS-3"},
	}
	for _, testCase := range cases {
		key, err := allocator.AllocateTaskKey(ctx, testCase.request)
		if err != nil || key != testCase.want {
			t.Fatalf("allocate %s: got %q err=%v, want %q", testCase.request.TaskID, key, err, testCase.want)
		}
	}
}
