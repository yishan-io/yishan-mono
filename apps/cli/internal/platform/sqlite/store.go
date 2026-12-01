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
