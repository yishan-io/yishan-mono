package memory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"

	"github.com/rs/zerolog/log"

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

func (s *Service) userEntryDir() index.EntryDir {
	return index.EntryDir{Dir: s.userDir, Scope: index.ScopeUser}
}

// projectEntryDir returns the entry directory of a known project. It depends
// on nothing but the project id: no checkout or context directory.
func (s *Service) projectEntryDir(ctx context.Context, projectID string) (index.EntryDir, error) {
	if !isProjectDirName(projectID) {
		return index.EntryDir{}, fmt.Errorf("%w: invalid project id %q", ErrInvalidTarget, projectID)
	}
	if s.projectsDir == "" {
		return index.EntryDir{}, fmt.Errorf("%w: %s", ErrScopeUnavailable, ScopeProject)
	}
	if s.projects != nil {
		ok, err := s.projects.HasProject(ctx, projectID)
		if err != nil {
			return index.EntryDir{}, fmt.Errorf("look up project %s: %w", projectID, err)
		}
		if !ok {
			return index.EntryDir{}, fmt.Errorf("%w: unknown project %s", ErrInvalidTarget, projectID)
		}
	}
	return index.ProjectEntryDir(s.projectsDir, projectID), nil
}

// isProjectDirName reports whether a project id can name its entry
// directory: one path segment, not "." or "..".
func isProjectDirName(projectID string) bool {
	return projectID != "" && projectID != "." && projectID != ".." &&
		!strings.ContainsAny(projectID, `/\`+"\x00")
}

// projectEntryDirs lists the entry directory of every project that has one.
func (s *Service) projectEntryDirs() []index.EntryDir {
	if s.projectsDir == "" {
		return nil
	}
	items, err := os.ReadDir(s.projectsDir)
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			log.Warn().Err(err).Str("dir", s.projectsDir).Msg("memory: list project directories failed")
		}
		return nil
	}
	var dirs []index.EntryDir
	for _, item := range items {
		if item.IsDir() && isProjectDirName(item.Name()) {
			dirs = append(dirs, index.ProjectEntryDir(s.projectsDir, item.Name()))
		}
	}
	return dirs
}

// ownEntryDirs lists the entry directories the service keeps: the user's and
// every project's.
func (s *Service) ownEntryDirs() []index.EntryDir {
	var dirs []index.EntryDir
	if s.userDir != "" {
		dirs = append(dirs, s.userEntryDir())
	}
	return append(dirs, s.projectEntryDirs()...)
}
