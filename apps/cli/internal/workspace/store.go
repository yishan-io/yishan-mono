package workspace

import (
	"context"
	"errors"
)

// ErrWorkspaceNotFound is returned by WorkspaceStore operations when the
// persisted row does not exist.
var ErrWorkspaceNotFound = errors.New("workspace not found")

// RecordUpdate carries the mutable fields of a persisted workspace.
type RecordUpdate struct {
	Status    *Status
	State     *State
	Health    *string
	LocalPath *string
	Branch    *string
	// Name is the user-chosen display name; nil leaves it unchanged.
	Name *string
}

// PullRequestHistory is a read projection of a persisted PR observation.
type PullRequestHistory struct {
	ID             string
	WorkspaceID    string
	OrganizationID string
	PRID           string
	Title          *string
	URL            *string
	Branch         *string
	BaseBranch     *string
	State          string
	Metadata       *string
	DetectedAt     string
	ResolvedAt     *string
}

// WorkspaceStore is the record store used by workspace lifecycle operations.
type WorkspaceStore interface {
	List(ctx context.Context) ([]Record, error)
	Update(ctx context.Context, workspaceID string, update RecordUpdate) error
}
