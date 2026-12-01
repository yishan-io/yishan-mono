package memory

import (
	"os"
	"path/filepath"

	"github.com/rs/zerolog/log"
)

// OnWorkspaceFilesChanged updates the index for changed workspace paths.
func (s *Service) OnWorkspaceFilesChanged(worktreePath string, projectID string, changedPaths []string) {
	for _, rel := range changedPaths {
		abs := filepath.Join(worktreePath, rel)
		if _, err := os.Stat(abs); os.IsNotExist(err) {
			if deleteErr := s.OnFileDeleted(abs); deleteErr != nil {
				log.Warn().Err(deleteErr).Str("path", abs).Msg("memory index delete failed")
			}
			continue
		}
		// Resolve the .my-context symlink before filtering so the watcher and
		// reconciliation index the same canonical file.
		resolved := abs
		if path, err := filepath.EvalSymlinks(abs); err == nil {
			resolved = path
		}
		if s.ShouldIndex(resolved) {
			if err := s.OnFileChanged(resolved, worktreePath, projectID); err != nil {
				log.Warn().Err(err).Str("path", resolved).Msg("memory index update failed")
			}
		}
	}
}
