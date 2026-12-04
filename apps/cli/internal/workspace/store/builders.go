package store

import (
	"yishan/apps/cli/internal/workspace"
)

// ProvisioningRow builds the local row written before a local create starts
// (status provisioning, empty path).
func ProvisioningRow(registration workspace.Registration) workspace.Record {
	return workspace.Record{
		ID:             registration.ID,
		Name:           registration.Name,
		OrganizationID: registration.OrganizationID,
		ProjectID:      registration.ProjectID,
		NodeID:         registration.NodeID,
		Kind:           registration.Kind,
		Status:         workspace.StatusProvisioning,
		Branch:         optionalString(registration.Branch),
		SourceBranch:   optionalString(registration.SourceBranch),
		LocalPath:      "",
	}
}

// ActiveUpdate builds the row update that finalizes a create (status active and
// worktree path).
func ActiveUpdate(created workspace.Workspace) workspace.RecordUpdate {
	status := workspace.StatusActive
	return workspace.RecordUpdate{
		Status:    &status,
		LocalPath: &created.Path,
	}
}

// StatusUpdate builds a row update that only flips the lifecycle status.
func StatusUpdate(status workspace.Status) workspace.RecordUpdate {
	return workspace.RecordUpdate{Status: &status}
}
