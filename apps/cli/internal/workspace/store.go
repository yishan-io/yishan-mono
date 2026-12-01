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
// Metadata is the raw JSON snapshot recorded by the PR tracker.
type PullRequestHistory struct {
	ID             string  `json:"id"`
	WorkspaceID    string  `json:"workspaceId"`
	OrganizationID string  `json:"organizationId"`
	PRID           string  `json:"prId"`
	Title          *string `json:"title"`
	URL            *string `json:"url"`
	Branch         *string `json:"branch"`
	BaseBranch     *string `json:"baseBranch"`
	State          string  `json:"state"`
	Metadata       *string `json:"metadata"`
	DetectedAt     string  `json:"detectedAt"`
	ResolvedAt     *string `json:"resolvedAt"`
}

// WorkspaceStore is the record store used by workspace lifecycle operations.
type WorkspaceStore interface {
	List(ctx context.Context) ([]Record, error)
	Update(ctx context.Context, workspaceID string, update RecordUpdate) error
}
