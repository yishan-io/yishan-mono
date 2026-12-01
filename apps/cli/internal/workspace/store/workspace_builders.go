package store

import (
	"yishan/apps/cli/internal/workspace"
)

// ProvisioningRow builds the local row written before a local create starts
// (status provisioning, empty path, active runtime state).
func ProvisioningRow(registration workspace.Registration) workspace.Record {
	return workspace.Record{
		ID:             registration.ID,
		OrganizationID: registration.OrganizationID,
		ProjectID:      registration.ProjectID,
		NodeID:         registration.NodeID,
		Kind:           registration.Kind,
		Status:         workspace.StatusProvisioning,
		Branch:         optionalString(registration.Branch),
		SourceBranch:   optionalString(registration.SourceBranch),
		LocalPath:      "",
		State:          workspace.StateActive,
	}
}

// ActiveUpdate builds the row update that finalizes a create (status active,
// runtime state, worktree path).
func ActiveUpdate(created workspace.Workspace) workspace.RecordUpdate {
	status := workspace.StatusActive
	state := created.State
	return workspace.RecordUpdate{
		Status:    &status,
		State:     &state,
		LocalPath: &created.Path,
	}
}

// StatusUpdate builds a row update that only flips the lifecycle status.
func StatusUpdate(status workspace.Status) workspace.RecordUpdate {
	return workspace.RecordUpdate{Status: &status}
}

// StateUpdate builds a row update that persists runtime state and health.
func StateUpdate(state workspace.State, health string) workspace.RecordUpdate {
	return workspace.RecordUpdate{State: &state, Health: &health}
}
