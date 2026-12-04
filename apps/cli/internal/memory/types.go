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
	// ErrSupersede marks a supersede whose replacement cannot take over.
	ErrSupersede = apperror.NewSentinel(apperror.InvalidParams, "cannot supersede memory entry")
)
