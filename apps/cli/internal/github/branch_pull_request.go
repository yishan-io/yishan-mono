package github

import (
	"context"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

// BranchPullRequestWithDetails returns the newest pull request whose head is
// branch in headRepository ("owner/name"), with its checks, deployments and
// review state, from the repository gh resolves for root. Pull requests from
// other repositories that reuse the branch name are ignored; with an empty
// headRepository only same-repository pull requests count. Results are cached
// for pullRequestCacheTTL.
func (c *Client) BranchPullRequestWithDetails(
	ctx context.Context,
	root string,
	branch string,
	headRepository string,
) (BranchPullRequestStatus, error) {
	if branch == "" {
		return BranchPullRequestStatus{}, apperror.New(apperror.InvalidParams, "branch is required")
	}
	cacheKey := root + "\n" + headRepository + "\n" + branch
	if cached, ok := c.cachedBranchPullRequest(cacheKey); ok {
		return cached, nil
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
	status := details.PullRequests[0]
	c.mu.Lock()
	c.prCache[cacheKey] = branchPullRequestCacheEntry{data: status, at: time.Now()}
	c.mu.Unlock()
	return status, nil
}

func (c *Client) cachedBranchPullRequest(cacheKey string) (BranchPullRequestStatus, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	entry, ok := c.prCache[cacheKey]
	if !ok || time.Since(entry.at) >= pullRequestCacheTTL {
		return BranchPullRequestStatus{}, false
	}
	return entry.data, true
}
