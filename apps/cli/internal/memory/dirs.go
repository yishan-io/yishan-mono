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

const (
	// memoryDirName holds entries under the Yishan home (user scope) and
	// under each org directory.
	memoryDirName = "memory"
	orgsDirName   = "orgs"
)

// entryDir resolves the memory directory of t. An org target with no OrgID
// takes the org of its ProjectID.
func (s *Service) entryDir(ctx context.Context, t Target) (index.EntryDir, error) {
	if s.homeDir == "" && (t.Scope == ScopeUser || t.Scope == ScopeOrg) {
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

func (s *Service) userEntryDir() index.EntryDir {
	return index.EntryDir{Dir: filepath.Join(s.homeDir, memoryDirName), Scope: index.ScopeUser}
}

func (s *Service) orgEntryDir(orgID string) index.EntryDir {
	return index.EntryDir{Dir: filepath.Join(s.homeDir, orgsDirName, orgID, memoryDirName), Scope: index.ScopeOrg,
		OrgID: orgID}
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

// homeEntryDirs lists the user directory and the org directories that exist
// on disk; none without a Yishan home.
func (s *Service) homeEntryDirs() []index.EntryDir {
	if s.homeDir == "" {
		return nil
	}
	dirs := []index.EntryDir{s.userEntryDir()}
	items, err := os.ReadDir(filepath.Join(s.homeDir, orgsDirName))
	if err != nil {
		return dirs
	}
	for _, item := range items {
		if item.IsDir() && validatePathSegment(item.Name()) == nil {
			dirs = append(dirs, s.orgEntryDir(item.Name()))
		}
	}
	return dirs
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
