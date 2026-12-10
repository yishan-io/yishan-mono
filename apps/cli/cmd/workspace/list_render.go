package workspace

import (
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

func renderWorkspacesList(
	response daemonrpc.LocalWorkspaceList,
	includeAll bool,
	includeProjectColumn bool,
	projectNames map[string]string,
) output.RenderData {
	rows := make([]map[string]any, 0, len(response.Workspaces))
	for _, workspace := range response.Workspaces {
		rows = append(rows, workspaceListRow(workspace, includeAll, includeProjectColumn, projectNames))
	}
	return output.RenderData{
		Title:   "workspaces",
		Columns: workspaceListColumns(includeAll, includeProjectColumn),
		Rows:    rows,
	}
}

// workspaceListRow is one row of the workspace list.
func workspaceListRow(
	workspace daemonrpc.LocalWorkspace,
	includeAll bool,
	includeProjectColumn bool,
	projectNames map[string]string,
) map[string]any {
	row := map[string]any{
		"id":        workspace.ID,
		"kind":      workspace.Kind,
		"branch":    workspace.Branch,
		"localPath": workspace.LocalPath,
	}
	if includeProjectColumn {
		if projectName, ok := projectNames[workspace.ProjectID]; ok && projectName != "" {
			row["project"] = projectName
		} else {
			row["project"] = workspace.ProjectID
		}
	}
	if includeAll {
		row["projectId"] = workspace.ProjectID
		row["nodeId"] = workspace.NodeID
		row["createdAt"] = workspace.CreatedAt
		row["updatedAt"] = workspace.UpdatedAt
	}
	return row
}

// workspaceListColumns lists the columns of the workspace list.
func workspaceListColumns(includeAll bool, includeProjectColumn bool) []string {
	if includeAll {
		return []string{
			"id",
			"kind",
			"branch",
			"localPath",
			"organizationId",
			"projectId",
			"nodeId",
			"createdAt",
			"updatedAt",
		}
	}
	if includeProjectColumn {
		return []string{"id", "project", "kind", "branch", "localPath"}
	}
	return []string{"id", "kind", "branch", "localPath"}
}
