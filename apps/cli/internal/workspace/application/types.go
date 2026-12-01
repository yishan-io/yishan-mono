// Package application owns the workspace create/close orchestration. The
// JSON-RPC handler is a thin wrapper: it decodes input, calls one
// Service method, and encodes output. Rollback policy lives here; the daemon
// implements the ports with its manager / SQLite store / event hub. Every
// workspace is created and closed on the daemon's own node.
package application

import "yishan/apps/cli/internal/workspace"

// CreateResult is the synchronous result of a create request; the actual
// create executes asynchronously.
type CreateResult struct {
	ID            string
	Status        string
	WorkspaceName string
	Branch        string
}

// CreatePlan is a prepared create: all state needed to execute a create
// request, produced by prepare and consumed by execute.
type CreatePlan struct {
	WorkspaceID    string
	LocalTaskID    string
	OrganizationID string
	ProjectID      string
	StartedEvent   StartedEvent
	LocalCreate    *workspace.CreateRequest
	Registration   *workspace.Registration
}

// CleanupRequest mirrors workspace.ClosePathRequest for the daemon's pending
// cleanup store (create rollback / close retry).
type CleanupRequest struct {
	WorkspaceID      string
	Path             string
	Branch           string
	RemoveBranch     bool
	ForceWorktree    bool
	ForceBranch      bool
	PostHook         string
	AgentSummaryDone bool
}
