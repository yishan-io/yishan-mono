package memory

import (
	"os"
	"path/filepath"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/index"
)

// OnWorkspaceFilesChanged updates the index for changed workspace paths.
func (s *Service) OnWorkspaceFilesChanged(worktreePath string, projectID string, changedPaths []string) {
	contextRoot := index.ResolveContextRoot(worktreePath)
	for _, rel := range changedPaths {
		abs := filepath.Join(worktreePath, rel)
		// Resolve the .my-context symlink before filtering so the watcher and
		// reconciliation index the same canonical file. The parent resolves
		// even when the file itself is gone.
		resolved := index.CanonicalTaskContextRoot(abs)
		if index.IsEntryPath(resolved, contextRoot) {
			if s.sandboxed() {
				continue
			}
			if err := s.onEntryFileChanged(resolved, index.ProjectEntryDir(contextRoot, projectID)); err != nil {
				log.Warn().Err(err).Str("path", resolved).Msg("memory entry index update failed")
			}
			continue
		}
		if _, err := os.Stat(abs); os.IsNotExist(err) {
			if deleteErr := s.OnFileDeleted(abs); deleteErr != nil {
				log.Warn().Err(deleteErr).Str("path", abs).Msg("memory index delete failed")
			}
			continue
		}
		if s.ShouldIndex(resolved) {
			if err := s.OnFileChanged(resolved, worktreePath, projectID); err != nil {
				log.Warn().Err(err).Str("path", resolved).Msg("memory index update failed")
			}
		}
	}
}
