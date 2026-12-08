package memory

import (
	"context"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/memory/index"
)

// Scope says whose memory an entry belongs to.
type Scope string

const (
	// ScopeUser holds the user's own preferences, shared by every project.
	ScopeUser Scope = index.ScopeUser
	// ScopeProject holds one project's decisions and discoveries.
	ScopeProject Scope = index.ScopeProject
)

// Target names the memory directory of one scope: ProjectID is required for
// the project scope.
type Target struct {
	Scope     Scope
	ProjectID string
}

// Actors that change memory, as recorded in the history.
const (
	ActorUser       = "user"
	ActorAgent      = "agent"
	ActorExtraction = "extraction"
	ActorCuration   = "curation"
	ActorMigration  = "migration" // the 0.27 conversion of 0.28; older history keeps it
	ActorUndo       = "undo"
)

// Origin says who makes a change. Changes that share a BatchID are undone
// together, so a curation run passes one BatchID to all its changes; an empty
// BatchID makes the change a batch of its own.
type Origin struct {
	Actor   string
	BatchID string
}

// ProjectLookup tells whether a project exists, so memory is not written for
// an unknown project id.
type ProjectLookup interface {
	HasProject(ctx context.Context, projectID string) (bool, error)
}

var (
	// ErrInvalidTarget marks a target with an unknown scope or a missing id.
	ErrInvalidTarget = apperror.NewSentinel(apperror.InvalidParams, "invalid memory target")
	// ErrScopeUnavailable marks a scope whose directory the service was
	// built without.
	ErrScopeUnavailable = apperror.NewSentinel(apperror.ToolUnavailable, "memory scope unavailable")
	// ErrNothingToUndo marks a batch that is unknown or already undone.
	ErrNothingToUndo = apperror.NewSentinel(apperror.NotFound, "no memory change to undo")
	// ErrUndoConflict marks an undo whose files changed after the batch.
	ErrUndoConflict = apperror.NewSentinel(apperror.InvalidParams, "memory changed since; cannot undo")
	// ErrSupersede marks a supersede whose replacement cannot take over.
	ErrSupersede = apperror.NewSentinel(apperror.InvalidParams, "cannot supersede memory entry")
)
