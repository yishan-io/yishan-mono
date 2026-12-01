package sqlite

import (
	"yishan/apps/cli/internal/workspace"
)

// WorkspaceToDomain converts a local SQLite row to the domain record.
func WorkspaceToDomain(row Workspace) workspace.Record {
	return workspace.Record{
		ID: row.ID, OrganizationID: row.OrganizationID, ProjectID: row.ProjectID, NodeID: row.NodeID,
		Kind: workspace.Kind(row.Kind), Status: workspace.Status(row.Status),
		Branch: row.Branch, SourceBranch: row.SourceBranch, LocalPath: row.LocalPath,
		State: workspace.State(row.State), Health: row.Health, Name: row.Name,
		CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt,
	}
}
