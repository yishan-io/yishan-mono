package daemonrpc

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/rpc"
)

// LocalWorkspace is one live workspace as project.listWithWorkspaces
// returns it.
type LocalWorkspace struct {
	ID           string `json:"id"`
	ProjectID    string `json:"projectId"`
	UserID       string `json:"userId"`
	NodeID       string `json:"nodeId"`
	Kind         string `json:"kind"`
	Status       string `json:"status"`
	Branch       string `json:"branch"`
	SourceBranch string `json:"sourceBranch"`
	LocalPath    string `json:"localPath"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
}

// LocalWorkspaceList is the workspaces of one or every project.
type LocalWorkspaceList struct {
	Workspaces []LocalWorkspace `json:"workspaces"`
}

// ProjectWorkspaces is one project with its live workspaces.
type ProjectWorkspaces struct {
	ID         string           `json:"id"`
	Name       string           `json:"name"`
	Workspaces []LocalWorkspace `json:"workspaces"`
}

// Caller makes one daemon RPC call; *daemonclient.Client is one.
type Caller interface {
	Call(ctx context.Context, method string, params any, out any) error
}

// ListProjectWorkspaces reads this machine's projects and workspaces from the
// daemon, which owns them.
func ListProjectWorkspaces(ctx context.Context, client Caller) ([]ProjectWorkspaces, error) {
	var projects []ProjectWorkspaces
	if err := client.Call(ctx, rpc.MethodProjectListWithWkspaces, nil, &projects); err != nil {
		return nil, fmt.Errorf("list workspaces from the daemon: %w", err)
	}
	return projects, nil
}

// FlattenWorkspaces collects the workspaces of every project, or of
// projectID only when it is set, with a project-name lookup.
func FlattenWorkspaces(projects []ProjectWorkspaces, projectID string) (LocalWorkspaceList, map[string]string) {
	response := LocalWorkspaceList{Workspaces: []LocalWorkspace{}}
	projectNames := make(map[string]string, len(projects))
	for _, project := range projects {
		projectNames[project.ID] = project.Name
		if projectID == "" || project.ID == projectID {
			response.Workspaces = append(response.Workspaces, project.Workspaces...)
		}
	}
	return response, projectNames
}

// FindWorkspace returns workspace workspaceID of project projectID.
func FindWorkspace(ctx context.Context, client Caller, projectID, workspaceID string) (LocalWorkspace, error) {
	projects, err := ListProjectWorkspaces(ctx, client)
	if err != nil {
		return LocalWorkspace{}, err
	}
	response, _ := FlattenWorkspaces(projects, projectID)
	for _, item := range response.Workspaces {
		if item.ID == workspaceID {
			return item, nil
		}
	}
	return LocalWorkspace{}, fmt.Errorf(
		"workspace %s was not found in project %s; run `yishan workspace list --project-id %s` to find a valid id",
		workspaceID,
		projectID,
		projectID,
	)
}
