package memory

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/legacy"
)

// CurationScope is one memory directory the curation tidies. ContextRoot is
// set for a project, whose archive/ the curation distills.
type CurationScope struct {
	Target      Target
	Dir         string
	ContextRoot string
}

// TaskOutcome is the outcome a finished Local Task recorded.
type TaskOutcome struct {
	TaskID    string
	Title     string
	ProjectID string
	Text      string
}

// CurationScopes lists the scopes the curation looks at: the user's, every
// project with a context directory the daemon's workspaces link, and those
// projects' orgs.
func (s *Service) CurationScopes(ctx context.Context) []CurationScope {
	var scopes []CurationScope
	if s.userDir != "" {
		scopes = append(scopes, CurationScope{Target: Target{Scope: ScopeUser}, Dir: s.userEntryDir().Dir})
	}
	orgs := map[string]bool{}
	for _, dir := range s.contextProjectDirs(ctx) {
		scope := CurationScope{
			Target: Target{Scope: ScopeProject, ProjectID: dir.ProjectID}, Dir: dir.Dir,
			ContextRoot: filepath.Dir(dir.Dir),
		}
		scopes = append(scopes, scope)
		if s.projects == nil || s.orgsDir == "" {
			continue
		}
		info, err := s.projects.ResolveProject(ctx, dir.ProjectID)
		if err != nil || info.OrgID == "" || orgs[info.OrgID] || validatePathSegment(info.OrgID) != nil {
			continue
		}
		orgs[info.OrgID] = true
		scopes = append(scopes, CurationScope{
			Target: Target{Scope: ScopeOrg, OrgID: info.OrgID}, Dir: s.orgEntryDir(info.OrgID).Dir,
		})
	}
	return scopes
}

// LatestChange returns the id of the newest change to dir that neither the
// curation made nor an undo, or 0: an undone curation is not redone until the
// scope changes again.
func (s *Service) LatestChange(ctx context.Context, dir string) (int64, error) {
	return s.history.LatestID(ctx, dir, ActorCuration, ActorUndo)
}

// PruneHistory deletes the changes recorded before before.
func (s *Service) PruneHistory(ctx context.Context, before time.Time) (int64, error) {
	return s.history.Prune(ctx, before)
}

// PendingArchives lists the archive/*.md files of a context root that are
// not distilled yet (distilled ones carry legacy.MigratedSuffix), by name.
func (s *Service) PendingArchives(contextRoot string) []string {
	matches, err := filepath.Glob(filepath.Join(contextRoot, "archive", "*.md"))
	if err != nil {
		return nil
	}
	sort.Strings(matches)
	return matches
}

// MarkArchiveDistilled renames an archive file with legacy.MigratedSuffix, so
// it is not distilled again.
func (s *Service) MarkArchiveDistilled(path string) error {
	if err := os.Rename(path, path+legacy.MigratedSuffix); err != nil {
		return fmt.Errorf("mark archive %s distilled: %w", path, err)
	}
	return nil
}

// TaskOutcomes reads the outcome.md of every task context the daemon knows.
// Tasks without an outcome are left out.
func (s *Service) TaskOutcomes(ctx context.Context) []TaskOutcome {
	if s.sources == nil {
		return nil
	}
	_, contexts, err := s.sources(ctx)
	if err != nil {
		log.Warn().Err(err).Msg("memory curation: list task contexts failed")
		return nil
	}
	var outcomes []TaskOutcome
	for _, ref := range contexts {
		data, err := os.ReadFile(filepath.Join(ref.Directory, "outcome.md"))
		if err != nil || strings.TrimSpace(string(data)) == "" {
			continue
		}
		outcomes = append(outcomes, TaskOutcome{
			TaskID: ref.TaskID, Title: ref.TaskTitle, ProjectID: ref.ProjectID, Text: string(data),
		})
	}
	return outcomes
}

// contextProjectDirs lists the project entry directory of every context root
// the daemon's workspaces link and the daemon owns, once each.
func (s *Service) contextProjectDirs(ctx context.Context) []index.EntryDir {
	if s.sources == nil {
		return nil
	}
	refs, _, err := s.sources(ctx)
	if err != nil {
		log.Warn().Err(err).Msg("memory curation: list workspaces failed")
		return nil
	}
	seen := map[string]bool{}
	var dirs []index.EntryDir
	for _, ref := range refs {
		contextRoot := index.ResolveContextRoot(ref.WorktreePath)
		if contextRoot == "" || seen[contextRoot] {
			continue
		}
		seen[contextRoot] = true
		if !s.ownsContextRoot(contextRoot) {
			continue
		}
		dirs = append(dirs, index.ProjectEntryDir(contextRoot, ref.ProjectID))
	}
	return dirs
}
