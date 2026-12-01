package worktree

import (
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/platform/config"
)

// DefaultWorktreePath returns the local path for a worktree of a repo key and
// workspace name (branch-like names are sanitized by ResolveCreatePaths).
func DefaultWorktreePath(repoKey string, workspaceName string) (string, error) {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, "worktrees", repoKey, workspaceName), nil
}

// AbsUserPath resolves a user path (~ expansion) to an absolute path.
func AbsUserPath(path string) (string, error) {
	if path == "~" || strings.HasPrefix(path, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		if path == "~" {
			path = home
		} else {
			path = filepath.Join(home, path[2:])
		}
	}
	return filepath.Abs(path)
}

// SafeRelativePath validates a relative path stays inside .yishan.
func SafeRelativePath(input string, field string) (string, error) {
	trimmed := strings.TrimSpace(input)
	if trimmed == "" || filepath.IsAbs(trimmed) {
		return "", apperror.New(apperror.InvalidParams, field+" must be relative")
	}
	cleaned := filepath.Clean(trimmed)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, ".."+string(filepath.Separator)) {
		return "", apperror.New(apperror.InvalidParams, field+" must not escape .yishan")
	}
	return cleaned, nil
}
