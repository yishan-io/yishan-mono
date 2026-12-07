package github

import (
	"context"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

// BranchPullRequestWithDetails returns the newest pull request whose head is
// branch in headRepository ("owner/name"), with its checks, deployments and
// review state, from the repository gh resolves for root. Pull requests from
// other repositories that reuse the branch name are ignored; with an empty
// headRepository only same-repository pull requests count. Results are not
// cached: callers decide how often to ask.
func (c *Client) BranchPullRequestWithDetails(
	ctx context.Context,
	root string,
	branch string,
	headRepository string,
) (BranchPullRequestStatus, error) {
	if branch == "" {
		return BranchPullRequestStatus{}, apperror.New(apperror.InvalidParams, "branch is required")
	}
	details, err := c.PullRequestDetails(ctx, PullRequestQuery{
		Root:    root,
		Targets: []PullRequestTarget{{Branch: branch, HeadRepository: headRepository}},
	})
	if err != nil {
		return BranchPullRequestStatus{}, err
	}
	log.Debug().Str("root", root).Str("branch", branch).Int("cost", details.Cost).
		Int("remaining", details.RateLimit.Remaining).Msg("pull request details read")
	return details.PullRequests[0], nil
}
