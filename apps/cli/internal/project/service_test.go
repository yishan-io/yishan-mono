package project

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
)

func listWithWorkspaces(t *testing.T, svc *Service) []ProjectWithWorkspaces {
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
	project := sqlite.Project{ID: "p1", OrganizationID: "org-1", Name: "Local", SourceType: "unknown"}
	if err := sqlite.NewProjectStore(database).
		Create(
			context.Background(),
			project,
			&sqlite.PrimaryWorkspaceInput{ID: "ws-1", NodeID: "node-1", LocalPath: "/p1"},
		); err != nil {
		t.Fatalf("create: %v", err)
	}
	projects := listWithWorkspaces(t, svc)
	if len(projects) != 1 || len(projects[0].Workspaces) != 1 || projects[0].Workspaces[0].Kind != "primary" {
		t.Fatalf("unexpected local list: %#v", projects)
	}
}
