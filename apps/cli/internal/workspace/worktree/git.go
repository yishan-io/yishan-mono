// Package worktree owns git worktree provisioning: path resolution, worktree
// creation, worktree removal, and branch cleanup. The workspace layer (manager,
// create flow) and the instance handle call it instead of invoking git
// directly. The package deliberately publishes no UI events and calls no cloud
// API; setup hooks and context links stay outside it.
package worktree

import (
	"errors"
	"strings"

	"yishan/apps/cli/internal/apperror"
)

// isNotGitRepositoryError reports whether err is an RPC error carrying git's
// "not a git repository" diagnostic. A worktree directory that still exists
// but has lost its git registration (no .git file/dir) can never be resolved
// by retrying, so callers treat it as an already-gone state.
func isNotGitRepositoryError(err error) bool {
	var worktreeErr *apperror.Error
	if !errors.As(err, &worktreeErr) {
		return false
	}
	return strings.Contains(worktreeErr.Message, "not a git repository")
}
