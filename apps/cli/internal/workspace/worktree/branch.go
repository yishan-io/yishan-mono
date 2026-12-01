package worktree

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// RemoveBranch deletes a branch in the repository at root.
func RemoveBranch(ctx context.Context, root string, branch string, force bool) error {
	if strings.TrimSpace(branch) == "" {
		return apperror.New(apperror.InvalidParams, "branch is required")
	}
	flag := "-d"
	if force {
		flag = "-D"
	}
	_, err := gitexec.CombinedOutput(ctx, root, "branch", flag, branch)
	return err
}
