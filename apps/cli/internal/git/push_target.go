package git

import (
	"context"
	"fmt"
	"strings"

	gitexec "yishan/apps/cli/internal/git/exec"
)

// PushTarget says where a branch's commits are pushed and which branch the
// branch's own remote treats as its default.
type PushTarget struct {
	// RemoteURL is the push URL of the remote the branch is pushed to; "" when
	// the repository has no remote.
	RemoteURL string
	// DefaultBranch is the default branch of the branch's fetch remote, read
	// from refs/remotes/<remote>/HEAD; "" when that ref is not set.
	DefaultBranch string
}

// BranchPushTarget resolves the push target of branch. The push remote follows
// git's own order: branch.<b>.pushRemote, remote.pushDefault,
// branch.<b>.remote, then origin (or the first remote).
func (c *Client) BranchPushTarget(ctx context.Context, root string, branch string) (PushTarget, error) {
	fetchRemote := configValue(ctx, root, "branch."+branch+".remote")
	if fetchRemote == "" || fetchRemote == "." {
		fallback, err := resolveRemote(ctx, root)
		if err != nil {
			return PushTarget{}, fmt.Errorf("list remotes: %w", err)
		}
		fetchRemote = fallback
	}
	if fetchRemote == "" {
		return PushTarget{}, nil
	}
	pushRemote := firstRemote(
		configValue(ctx, root, "branch."+branch+".pushRemote"),
		configValue(ctx, root, "remote.pushDefault"),
		fetchRemote,
	)
	remoteURL, err := gitexec.Output(ctx, root, "remote", "get-url", "--push", pushRemote)
	if err != nil {
		return PushTarget{}, fmt.Errorf("read push url of remote %s: %w", pushRemote, err)
	}
	return PushTarget{
		RemoteURL:     strings.TrimSpace(remoteURL),
		DefaultBranch: remoteDefaultBranch(ctx, root, fetchRemote),
	}, nil
}

// remoteDefaultBranch reads refs/remotes/<remote>/HEAD, which clone sets and
// `git remote set-head` updates. It returns "" when the ref is missing.
func remoteDefaultBranch(ctx context.Context, root string, remote string) string {
	ref, err := gitexec.Output(ctx, root, "symbolic-ref", "--short", "refs/remotes/"+remote+"/HEAD")
	if err != nil {
		return ""
	}
	branch, _ := strings.CutPrefix(strings.TrimSpace(ref), remote+"/")
	return branch
}

// configValue returns a git config value, or "" when the key is not set.
func configValue(ctx context.Context, root string, key string) string {
	value, err := gitexec.Output(ctx, root, "config", "--get", key)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(value)
}

// firstRemote returns the first value that names a remote ("." means the
// local repository and is skipped).
func firstRemote(values ...string) string {
	for _, value := range values {
		if value != "" && value != "." {
			return value
		}
	}
	return ""
}
