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
)

// CurationScope is one memory directory the curation tidies. ContextRoot is
// set for a project whose archive/ the curation distills.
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

// CurationScopes lists the scopes the curation looks at: the user's, and
// every project that has entries or a workspace. ContextRoot is set for a
// project whose workspaces link a context root the daemon owns.
func (s *Service) CurationScopes(ctx context.Context) []CurationScope {
	var scopes []CurationScope
	if s.userDir != "" {
		scopes = append(scopes, CurationScope{Target: Target{Scope: ScopeUser}, Dir: s.userEntryDir().Dir})
	}
	roots := s.ownedContextRoots(ctx)
	seen := map[string]bool{}
	add := func(dir index.EntryDir) {
		if seen[dir.ProjectID] {
			return
		}
		seen[dir.ProjectID] = true
		scopes = append(scopes, CurationScope{
			Target: Target{Scope: ScopeProject, ProjectID: dir.ProjectID}, Dir: dir.Dir,
			ContextRoot: roots[dir.ProjectID],
		})
	}
	for _, dir := range s.projectEntryDirs() {
		add(dir)
	}
	if s.projectsDir != "" {
		for _, projectID := range sortedKeys(roots) {
			add(index.ProjectEntryDir(s.projectsDir, projectID))
		}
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
// not distilled yet (distilled ones carry distilledSuffix), by name.
func (s *Service) PendingArchives(contextRoot string) []string {
	matches, err := filepath.Glob(filepath.Join(contextRoot, "archive", "*.md"))
	if err != nil {
		return nil
	}
	sort.Strings(matches)
	return matches
}

// distilledSuffix marks an archive file whose facts curation took in.
const distilledSuffix = ".migrated"

// MarkArchiveDistilled renames an archive file with distilledSuffix, so it is
// not distilled again.
func (s *Service) MarkArchiveDistilled(path string) error {
	if err := os.Rename(path, path+distilledSuffix); err != nil {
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

// ownedContextRoots maps each project with a workspace to the first context
// root its workspaces link that the daemon owns. A root is listed once.
func (s *Service) ownedContextRoots(ctx context.Context) map[string]string {
	if s.sources == nil {
		return nil
	}
	refs, _, err := s.sources(ctx)
	if err != nil {
		log.Warn().Err(err).Msg("memory curation: list workspaces failed")
		return nil
	}
	seen := map[string]bool{}
	roots := map[string]string{}
	for _, ref := range refs {
		contextRoot := index.ResolveContextRoot(ref.WorktreePath)
		if ref.ProjectID == "" || !isProjectDirName(ref.ProjectID) || contextRoot == "" || seen[contextRoot] {
			continue
		}
		seen[contextRoot] = true
		if _, ok := roots[ref.ProjectID]; !ok && s.ownsContextRoot(contextRoot) {
			roots[ref.ProjectID] = contextRoot
		}
	}
	return roots
}

func (s *Service) ownsContextRoot(contextRoot string) bool {
	return s.ownsRoot == nil || s.ownsRoot(contextRoot)
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for key := range m {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
