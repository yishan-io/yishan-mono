package memory

import (
	"context"
	"fmt"
	"path/filepath"

	"yishan/apps/cli/internal/memory/index"
)

// entryDir resolves the memory directory of t.
func (s *Service) entryDir(ctx context.Context, t Target) (index.EntryDir, error) {
	switch t.Scope {
	case ScopeUser:
		if s.userDir == "" {
			return index.EntryDir{}, fmt.Errorf("%w: %s", ErrScopeUnavailable, t.Scope)
		}
		return s.userEntryDir(), nil
	case ScopeProject:
		return s.projectEntryDir(ctx, t.ProjectID)
	default:
		return index.EntryDir{}, fmt.Errorf("%w: unknown scope %q", ErrInvalidTarget, t.Scope)
	}
}

// writeDir returns the entry directory a write of origin goes to. The
// background work may not write to a context root another home owns.
func (s *Service) writeDir(ctx context.Context, origin Origin, t Target) (index.EntryDir, error) {
	dir, err := s.entryDir(ctx, t)
	if err != nil || t.Scope != ScopeProject || !isBackgroundActor(origin.Actor) {
		return dir, err
	}
	if root := filepath.Dir(dir.Dir); !s.ownsContextRoot(root) {
		return index.EntryDir{}, fmt.Errorf("%w: %s", ErrForeignContext, root)
	}
	return dir, nil
}

func (s *Service) ownsContextRoot(contextRoot string) bool {
	return s.ownsRoot == nil || s.ownsRoot(contextRoot)
}

func isBackgroundActor(actor string) bool {
	return actor == ActorExtraction || actor == ActorCuration
}

func (s *Service) userEntryDir() index.EntryDir {
	return index.EntryDir{Dir: s.userDir, Scope: index.ScopeUser}
}

func (s *Service) projectEntryDir(ctx context.Context, projectID string) (index.EntryDir, error) {
	if projectID == "" {
		return index.EntryDir{}, fmt.Errorf("%w: project id is required", ErrInvalidTarget)
	}
	if s.projects == nil {
		return index.EntryDir{}, fmt.Errorf("%w: %s", ErrNoContextRoot, projectID)
	}
	info, err := s.projects.ResolveProject(ctx, projectID)
	if err != nil {
		return index.EntryDir{}, fmt.Errorf("resolve project %s: %w", projectID, err)
	}
	if info.ContextRoot == "" {
		return index.EntryDir{}, fmt.Errorf("%w: %s", ErrNoContextRoot, projectID)
	}
	return index.ProjectEntryDir(info.ContextRoot, projectID), nil
}

// ownEntryDirs lists the entry directories the service keeps itself: the
// user's.
func (s *Service) ownEntryDirs() []index.EntryDir {
	if s.userDir == "" {
		return nil
	}
	return []index.EntryDir{s.userEntryDir()}
}
