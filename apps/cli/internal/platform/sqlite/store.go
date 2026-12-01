package sqlite

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/workspace"
)

// Store implements workspace.WorkspaceStore over the raw SQLite store,
// converting between domain records and the SQLite rows. The
// workspace layer depends on this adapter through the interface, never on the
// database package directly.
type Store struct {
	raw *WorkspaceStore
}

// NewStore wraps a raw SQLite workspace store.
func NewStore(raw *WorkspaceStore) *Store {
	return &Store{raw: raw}
}

func (s *Store) List(ctx context.Context) ([]workspace.Record, error) {
	rows, err := s.raw.List(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]workspace.Record, 0, len(rows))
	for _, row := range rows {
		out = append(out, WorkspaceToDomain(row))
	}
	return out, nil
}

func (s *Store) Update(ctx context.Context, workspaceID string, update workspace.RecordUpdate) error {
	err := s.raw.Update(ctx, workspaceID, storedUpdateFromDomain(update))
	if errors.Is(err, ErrWorkspaceNotFound) {
		return workspace.ErrWorkspaceNotFound
	}
	return err
}

func (s *Store) ListPRsByWorkspace(ctx context.Context, workspaceID string) ([]workspace.StoredPullRequest, error) {
	rows, err := s.raw.ListPRsByWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	out := make([]workspace.StoredPullRequest, 0, len(rows))
	for _, row := range rows {
		out = append(out, storedPullRequestFromRow(row))
	}
	return out, nil
}

func (s *Store) UpsertPR(ctx context.Context, pullRequest *workspace.StoredPullRequest) error {
	return s.raw.UpsertPR(ctx, storedPullRequestToRow(pullRequest))
}

func (s *Store) ResolvePR(ctx context.Context, workspaceID string, pullRequestID string) error {
	return s.raw.ResolvePR(ctx, workspaceID, pullRequestID)
}

// storedUpdateFromDomain converts the domain update to the raw row update.
func storedUpdateFromDomain(update workspace.RecordUpdate) WorkspaceUpdate {
	return WorkspaceUpdate{
		Status:    (*string)(update.Status),
		State:     (*string)(update.State),
		Health:    update.Health,
		LocalPath: update.LocalPath,
		Branch:    update.Branch,
		Name:      update.Name,
	}
}

// storedPullRequestFromRow converts a raw PR row to the domain view.
func storedPullRequestFromRow(row WorkspacePullRequest) workspace.StoredPullRequest {
	return workspace.StoredPullRequest{
		ID:             row.ID,
		WorkspaceID:    row.WorkspaceID,
		OrganizationID: row.OrganizationID,
		PRID:           row.PRID,
		Title:          row.Title,
		URL:            row.URL,
		Branch:         row.Branch,
		BaseBranch:     row.BaseBranch,
		State:          row.State,
		Metadata:       row.Metadata,
		DetectedAt:     row.DetectedAt,
		ResolvedAt:     row.ResolvedAt,
	}
}

// storedPullRequestToRow converts the domain PR to a raw row.
func storedPullRequestToRow(pr *workspace.StoredPullRequest) *WorkspacePullRequest {
	if pr == nil {
		return nil
	}
	return &WorkspacePullRequest{
		ID:             pr.ID,
		WorkspaceID:    pr.WorkspaceID,
		OrganizationID: pr.OrganizationID,
		PRID:           pr.PRID,
		Title:          pr.Title,
		URL:            pr.URL,
		Branch:         pr.Branch,
		BaseBranch:     pr.BaseBranch,
		State:          pr.State,
		Metadata:       pr.Metadata,
		DetectedAt:     pr.DetectedAt,
		ResolvedAt:     pr.ResolvedAt,
	}
}
