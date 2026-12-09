package project_test

import (
	"context"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
)

func listWithWorkspaces(t *testing.T, svc *project.Service) []project.WithWorkspaces {
	t.Helper()
	result, err := svc.ListWithWorkspaces(context.Background())
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	return result
}

func TestListWithWorkspaces_ServesLocalRows(t *testing.T) {
	svc, database := newLocalTestService(t)
	record := project.Project{ID: "p1", Name: "Local", SourceType: "unknown"}
	if err := projectstore.NewProjects(database).
		Create(
			context.Background(),
			record,
			&project.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/p1"},
		); err != nil {
		t.Fatalf("create: %v", err)
	}
	projects := listWithWorkspaces(t, svc)
	if len(projects) != 1 || len(projects[0].Workspaces) != 1 || projects[0].Workspaces[0].Kind != "primary" {
		t.Fatalf("unexpected local list: %#v", projects)
	}
}

func TestListWithWorkspaces_MarksFolderProjectWorkspacesNonGit(t *testing.T) {
	svc, database := newLocalTestService(t)
	projects := projectstore.NewProjects(database)
	for _, record := range []project.Project{
		{ID: "folder", Name: "Notes", SourceType: project.SourceFolder},
		{ID: "repo", Name: "Repo", SourceType: "git-local"},
	} {
		primary := &project.PrimaryWorkspaceInput{ID: record.ID + "-ws", NodeID: "node-1", LocalPath: "/" + record.ID}
		if err := projects.Create(context.Background(), record, primary); err != nil {
			t.Fatalf("create %s: %v", record.ID, err)
		}
	}

	nonGit := map[string]bool{}
	for _, listed := range listWithWorkspaces(t, svc) {
		nonGit[listed.ID] = listed.Workspaces[0].NonGit
	}
	if !nonGit["folder"] || nonGit["repo"] {
		t.Fatalf("nonGit = %v, want only the folder project's workspace marked", nonGit)
	}
}
