package project_test

import (
	"context"
	"testing"
	"yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"

	"yishan/apps/cli/internal/rpc"
)

func listWithWorkspaces(t *testing.T, svc *project.Service) []project.ProjectWithWorkspaces {
	t.Helper()
	result, err := svc.ListWithWorkspaces(
		context.Background(),
		rpc.ProjectListWithWorkspacesParams{OrganizationID: "org-1"},
	)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	return result
}

func TestListWithWorkspaces_ServesLocalRows(t *testing.T) {
	svc, database := newLocalTestService(t)
	record := project.Project{ID: "p1", OrganizationID: "org-1", Name: "Local", SourceType: "unknown"}
	if err := projectstore.NewProjectStore(database).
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
