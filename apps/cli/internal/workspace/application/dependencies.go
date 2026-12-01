package application

import (
	"context"

	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

// The interfaces in this file are the capabilities the Service needs from the
// outside world. The daemon implements them with its manager, API client,
// SQLite store, relay connection, and event hub; the application package never
// imports daemon or transport types. They are injected via the constructor so
// tests can substitute fakes.

// Project is the domain-shaped project metadata needed for create routing
// (a transport-free view of the api-service project record).
type Project struct {
	ID             string
	RepoKey        string
	RepoURL        string
	SetupScript    string
	ContextEnabled bool
}

// WorkspaceRecords owns workspace record persistence in the local SQLite
// database, the only copy of workspace records.
type WorkspaceRecords interface {
	// ClosePersisted flips the local row to closed (tolerates a missing row).
	ClosePersisted(ctx context.Context, workspaceID string) error
}

// Instances owns the runtime instances of open workspaces (the manager today,
// the instance registry in Phase 3).
type Instances interface {
	StopWorkspaceTerminals(workspaceID string) []string
	CloseWorkspace(ctx context.Context, req workspace.CloseCommand) (workspace.CloseResult, error)
	CloseWorkspacePath(ctx context.Context, req workspace.ClosePathRequest) (workspace.CloseResult, error)
	SetState(workspaceID string, state instance.State, health instance.Health) error
	Get(workspaceID string) (workspace.Workspace, error)
	RemoveFromMemory(workspaceID string)
	// WatchAndTrack registers the filesystem watcher and PR tracker for an
	// open workspace; Unwatch and StopTracking remove them independently
	// (the create-rollback cleanup mirrors createflow's split hooks).
	WatchAndTrack(ws workspace.Workspace) error
	Unwatch(path string)
	StopTracking(workspaceID string)
}

// AgentCleanup finishes the admission barrier for a workspace close.
type AgentCleanup interface {
	Abort()
	Commit()
}

// Dependencies wires the Service. The function hooks are the daemon-side side
// effects of close/rollback (pending cleanup store, token-usage sync, agent
// summarization, hook warnings) that have no domain shape yet.
type Dependencies struct {
	Records   WorkspaceRecords
	Instances Instances

	// WorkspaceAvailabilityChanged notifies consumers after the authoritative
	// local workspace set changes through create, close, or close retry.
	WorkspaceAvailabilityChanged func()

	UnlinkLocalTaskWorkspace func(context.Context, string) error

	// BeginAgentCleanup can return a handle even when stopping agents fails.
	BeginAgentCleanup func(ctx context.Context, workspaceID string) (AgentCleanup, error)

	// Close / rollback side effects (daemon infrastructure).
	SyncUsage          func(source string)
	RegisterCleanup    func(req CleanupRequest) error
	RemoveCleanup      func(workspaceID string) error
	MarkCleanupFailure func(workspaceID string, cleanupErr error) error
	ClaimAgentSummary  func(workspaceID string) (bool, error)
	SummarizeAgents    func(workspaceID string, req workspace.CloseCommand)
	ClearAgentUsage    func(workspaceID string)
}
