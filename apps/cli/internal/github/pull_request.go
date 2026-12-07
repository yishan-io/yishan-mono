package github

import (
	"context"
	"fmt"
	"os"

	"github.com/rs/zerolog/log"
)

type ghRepo struct {
	NameWithOwner string `json:"nameWithOwner"`
}

// RepositoryNameWithOwner returns the "owner/name" of the repository gh
// resolves for root: the one its pull request commands and {owner}/{repo}
// placeholders use.
func (c *Client) RepositoryNameWithOwner(ctx context.Context, root string) (string, error) {
	repo := ghRepo{}
	if err := c.ghJSON(ctx, root, &repo, "repo", "view", "--json", "nameWithOwner"); err != nil {
		return "", err
	}
	if repo.NameWithOwner == "" {
		return "", &Failure{Kind: FailureNotFound, Message: "gh resolved no repository"}
	}
	return repo.NameWithOwner, nil
}

func (c *Client) MergePullRequest(
	ctx context.Context,
	root string,
	prNumber int,
	method string,
	deleteBranch bool,
) (string, error) {
	repoNameWithOwner, err := c.RepositoryNameWithOwner(ctx, root)
	if err != nil {
		return "", err
	}

	// When deleteBranch is requested we need the head branch name so we can
	// delete the remote ref via the API after the merge succeeds. Fetch it
	// before merging because the PR data may become unavailable afterwards.
	var headBranch string
	if deleteBranch && repoNameWithOwner != "" {
		headBranch, _ = c.getPullRequestHeadBranch(ctx, root, prNumber)
	}

	args := []string{"pr", "merge", fmt.Sprintf("%d", prNumber)}

	switch method {
	case "squash":
		args = append(args, "--squash")
	case "rebase":
		args = append(args, "--rebase")
	default:
		args = append(args, "--merge")
	}

	// Never pass --delete-branch to gh pr merge. In worktree setups gh tries
	// to checkout the base branch locally before deleting the feature branch,
	// which fails with "fatal: '<base>' is already used by worktree at ...".
	// Instead we delete the remote branch via the API after the merge succeeds.

	var out string
	if repoNameWithOwner == "" {
		out, err = c.ghCommand(ctx, root, args...)
	} else {
		args = append(args, "--repo", repoNameWithOwner)
		out, err = c.ghCommand(ctx, os.TempDir(), args...)
	}
	if err != nil {
		return "", err
	}

	if deleteBranch && repoNameWithOwner != "" && headBranch != "" {
		if delErr := c.deleteRemoteBranch(ctx, root, repoNameWithOwner, headBranch); delErr != nil {
			log.Warn().
				Err(delErr).
				Str("repo", repoNameWithOwner).
				Str("branch", headBranch).
				Msg("pr merge: failed to delete remote branch")
		}
	}

	return out, nil
}

// getPullRequestHeadBranch returns the head branch name for the given PR number.
func (c *Client) getPullRequestHeadBranch(ctx context.Context, root string, prNumber int) (string, error) {
	type prView struct {
		HeadRefName string `json:"headRefName"`
	}
	var pr prView
	if err := c.ghJSON(ctx, root, &pr,
		"pr", "view", fmt.Sprintf("%d", prNumber),
		"--json", "headRefName",
	); err != nil {
		return "", err
	}
	return pr.HeadRefName, nil
}

// deleteRemoteBranch deletes a branch on the remote repository via the GitHub API.
func (c *Client) deleteRemoteBranch(
	ctx context.Context,
	root string,
	repoNameWithOwner string,
	branch string,
) error {
	_, err := c.ghCommand(ctx, root,
		"api", "--method", "DELETE", "--silent",
		fmt.Sprintf("repos/%s/git/refs/heads/%s", repoNameWithOwner, branch),
	)
	return err
}

func (c *Client) ClosePullRequest(ctx context.Context, root string, prNumber int) (string, error) {
	return c.ghCommand(ctx, root, "pr", "close", fmt.Sprintf("%d", prNumber))
}
