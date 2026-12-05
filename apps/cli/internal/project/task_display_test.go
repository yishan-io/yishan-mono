package project_test

import (
	"context"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"

	domain "yishan/apps/cli/internal/localtask"
)

func TestResolveTaskProjects_ReadsLocalProjects(t *testing.T) {
	svc, database := newLocalTestService(t)
	project := project.Project{
		ID:         "project-1",
		Name:       "Example",
		Icon:       "code",
		Color:      "#123456",
		SourceType: "unknown",
	}
	if err := projectstore.NewProjects(database).Create(context.Background(), project, nil); err != nil {
		t.Fatalf("create project: %v", err)
	}
	resolved, err := svc.ResolveTaskProjects(context.Background(), []string{"project-1", "deleted-project"})
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	want := domain.ProjectDisplay{ID: "project-1", Name: "Example", Icon: "code", Color: "#123456"}
	if len(resolved) != 1 || resolved["project-1"] != want {
		t.Fatalf("unexpected resolution: %#v", resolved)
	}
	if _, found, _ := svc.ResolveTaskProject(context.Background(), "deleted-project"); found {
		t.Fatal("a deleted project must not resolve")
	}
}
