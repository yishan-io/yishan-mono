package memory

import (
	"context"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/memory/index"
)

// Scope says whose memory an entry belongs to.
type Scope string

const (
	// ScopeUser holds the user's own preferences, shared by every org.
	ScopeUser Scope = index.ScopeUser
	// ScopeOrg holds one organization's conventions, local to this machine.
	ScopeOrg Scope = index.ScopeOrg
	// ScopeProject holds one project's decisions and discoveries.
	ScopeProject Scope = index.ScopeProject
)

// Target names the memory directory of one scope: OrgID is required for the
// org scope, ProjectID for the project scope.
type Target struct {
	Scope     Scope
	OrgID     string
	ProjectID string
}

// Actors that change memory, as recorded in the history.
const (
	ActorUser       = "user"
	ActorAgent      = "agent"
	ActorExtraction = "extraction"
	ActorCuration   = "curation"
	ActorMigration  = "migration"
	ActorUndo       = "undo"
)

// Origin says who makes a change. Changes that share a BatchID are undone
// together, so a curation run passes one BatchID to all its changes; an empty
// BatchID makes the change a batch of its own.
type Origin struct {
	Actor   string
	BatchID string
}

// ProjectInfo is what memory needs to know about a project. ContextRoot is
// empty when the project has no local context directory.
type ProjectInfo struct {
	OrgID       string
	ContextRoot string
}

// ProjectResolver finds a project's organization and context directory.
type ProjectResolver interface {
	ResolveProject(ctx context.Context, projectID string) (ProjectInfo, error)
}

var (
	// ErrInvalidTarget marks a target with an unknown scope or a missing id.
	ErrInvalidTarget = apperror.NewSentinel(apperror.InvalidParams, "invalid memory target")
	// ErrNoContextRoot marks a project without a local context directory.
	ErrNoContextRoot = apperror.NewSentinel(apperror.NotFound, "project has no context directory")
	// ErrScopeUnavailable marks the user or org scope of a service built
	// without a Yishan home.
	ErrScopeUnavailable = apperror.NewSentinel(apperror.ToolUnavailable, "memory scope unavailable")
	// ErrNothingToUndo marks a batch that is unknown or already undone.
	ErrNothingToUndo = apperror.NewSentinel(apperror.NotFound, "no memory change to undo")
	// ErrUndoConflict marks an undo whose files changed after the batch.
	ErrUndoConflict = apperror.NewSentinel(apperror.InvalidParams, "memory changed since; cannot undo")
	// ErrSupersede marks a supersede whose replacement cannot take over.
	ErrSupersede = apperror.NewSentinel(apperror.InvalidParams, "cannot supersede memory entry")
	// ErrForeignContext rejects a background write into a context directory
	// another Yishan home owns.
	ErrForeignContext = apperror.NewSentinel(apperror.ToolUnavailable,
		"the context directory belongs to another Yishan home")
)
