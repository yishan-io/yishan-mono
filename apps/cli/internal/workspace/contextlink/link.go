package contextlink

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/workspace"
)

// EnsureLink creates the per-repo context directory (if missing) and
// links it from `<worktreePath>/.my-context`. It is idempotent: if the link is
// already correct, it is left in place; existing non-symlink entries at the
// link path are left untouched to avoid clobbering user data.
//
// The link's name is the home's (config.ContextDirName), so the default and
// the development home each link the user's own clones. Another home sharing
// .my-context links only the worktrees inside it, leaving the clones to the
// default home.
func EnsureLink(contextPath string, worktreePath string) error {
	if !config.LinksOutsideHome() && !config.IsInHome(worktreePath) {
		return nil
	}
	if err := os.MkdirAll(contextPath, 0o755); err != nil {
		return fmt.Errorf("ensure context dir: %w", err)
	}

	EnsureGitExclude(worktreePath, workspace.ContextLinkName())

	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName())
	info, err := os.Lstat(linkPath)
	if err == nil {
		if info.Mode()&os.ModeSymlink == 0 {
			return nil
		}
		existingTarget, readErr := os.Readlink(linkPath)
		if readErr == nil && existingTarget == contextPath {
			return nil
		}
		if removeErr := os.Remove(linkPath); removeErr != nil {
			return fmt.Errorf("remove stale context link: %w", removeErr)
		}
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("inspect context link: %w", err)
	}

	if err := os.Symlink(contextPath, linkPath); err != nil {
		if runtime.GOOS == "windows" {
			return fmt.Errorf(
				"create context symlink: %w (on Windows, enable Developer Mode or grant SeCreateSymbolicLinkPrivilege)",
				err,
			)
		}
		return fmt.Errorf("create context symlink: %w", err)
	}
	return nil
}

// removeContextLink removes `<worktreePath>/.my-context` only if it is a
// symlink pointing at `contextPath`. Non-symlink entries and symlinks with
// other targets are left untouched to avoid clobbering user data. Returns nil
// when there is nothing to remove.
func removeContextLink(contextPath string, worktreePath string) error {
	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName())
	info, err := os.Lstat(linkPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("inspect context link: %w", err)
	}
	if info.Mode()&os.ModeSymlink == 0 {
		// User-created folder/file; leave alone.
		return nil
	}
	existingTarget, readErr := os.Readlink(linkPath)
	if readErr != nil {
		return fmt.Errorf("read context link: %w", readErr)
	}
	if existingTarget != contextPath {
		// Symlink points somewhere else; the user or another tool owns it.
		return nil
	}
	if err := os.Remove(linkPath); err != nil {
		return fmt.Errorf("remove context link: %w", err)
	}
	return nil
}
