package memory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/memory/index"
)

// entryDir resolves the memory directory of t. An org target with no OrgID
// takes the org of its ProjectID.
func (s *Service) entryDir(ctx context.Context, t Target) (index.EntryDir, error) {
	if (t.Scope == ScopeUser && s.userDir == "") || (t.Scope == ScopeOrg && s.orgsDir == "") {
		return index.EntryDir{}, fmt.Errorf("%w: %s", ErrScopeUnavailable, t.Scope)
	}
	switch t.Scope {
	case ScopeUser:
		return s.userEntryDir(), nil
	case ScopeOrg:
		if t.OrgID == "" && t.ProjectID != "" && s.projects != nil {
			info, err := s.projects.ResolveProject(ctx, t.ProjectID)
			if err != nil {
				return index.EntryDir{}, fmt.Errorf("resolve project %s: %w", t.ProjectID, err)
			}
			t.OrgID = info.OrgID
		}
		if err := validatePathSegment(t.OrgID); err != nil {
			return index.EntryDir{}, fmt.Errorf("%w: org id: %w", ErrInvalidTarget, err)
		}
		return s.orgEntryDir(t.OrgID), nil
	case ScopeProject:
		return s.projectEntryDir(ctx, t.ProjectID)
	default:
		return index.EntryDir{}, fmt.Errorf("%w: unknown scope %q", ErrInvalidTarget, t.Scope)
	}
}

// sandboxed reports whether project memory lives in the service's own
// directory instead of the shared context directories.
func (s *Service) sandboxed() bool { return s.projectsDir != "" }

func (s *Service) userEntryDir() index.EntryDir {
	return index.EntryDir{Dir: s.userDir, Scope: index.ScopeUser}
}

func (s *Service) orgEntryDir(orgID string) index.EntryDir {
	return index.EntryDir{Dir: filepath.Join(s.orgsDir, orgID), Scope: index.ScopeOrg, OrgID: orgID}
}

func (s *Service) sandboxProjectEntryDir(projectID string) index.EntryDir {
	return index.EntryDir{Dir: filepath.Join(s.projectsDir, projectID), Scope: index.ScopeProject,
		ProjectID: projectID}
}

func (s *Service) projectEntryDir(ctx context.Context, projectID string) (index.EntryDir, error) {
	if projectID == "" {
		return index.EntryDir{}, fmt.Errorf("%w: project id is required", ErrInvalidTarget)
	}
	if s.sandboxed() {
		if err := validatePathSegment(projectID); err != nil {
			return index.EntryDir{}, fmt.Errorf("%w: project id: %w", ErrInvalidTarget, err)
		}
		return s.sandboxProjectEntryDir(projectID), nil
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
// user's, those of the orgs on disk and, in a sandbox, those of the projects
// on disk.
func (s *Service) ownEntryDirs() []index.EntryDir {
	var dirs []index.EntryDir
	if s.userDir != "" {
		dirs = append(dirs, s.userEntryDir())
	}
	for _, orgID := range subdirectories(s.orgsDir) {
		dirs = append(dirs, s.orgEntryDir(orgID))
	}
	if s.sandboxed() {
		for _, projectID := range subdirectories(s.projectsDir) {
			dirs = append(dirs, s.sandboxProjectEntryDir(projectID))
		}
	}
	return dirs
}

// subdirectories lists the directories in dir whose names are plain path
// segments; none when dir is empty or missing.
func subdirectories(dir string) []string {
	if dir == "" {
		return nil
	}
	items, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var names []string
	for _, item := range items {
		if item.IsDir() && validatePathSegment(item.Name()) == nil {
			names = append(names, item.Name())
		}
	}
	return names
}

// validatePathSegment accepts an id that names exactly one directory.
func validatePathSegment(id string) error {
	switch {
	case id == "":
		return errors.New("must not be empty")
	case id == "." || id == ".." || strings.ContainsAny(id, `/\`) || strings.ContainsRune(id, 0):
		return fmt.Errorf("%q is not a plain name", id)
	default:
		return nil
	}
}
