package github

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

// branchPullRequestListLimit bounds how many pull requests with the branch's
// name are read before filtering by head repository: forks reuse branch names,
// so the newest match is not always the workspace's own pull request.
const branchPullRequestListLimit = 10

const branchPullRequestFields = "number,title,url,state,reviewDecision,isDraft,mergedAt," +
	"headRefName,baseRefName,headRefOid,headRepository,headRepositoryOwner,isCrossRepository"

type ghBranchPullRequest struct {
	Number         int    `json:"number"`
	Title          string `json:"title"`
	URL            string `json:"url"`
	State          string `json:"state"`
	ReviewDecision string `json:"reviewDecision"`
	IsDraft        bool   `json:"isDraft"`
	MergedAt       string `json:"mergedAt"`
	HeadRefName    string `json:"headRefName"`
	BaseRefName    string `json:"baseRefName"`
	HeadRefOID     string `json:"headRefOid"`
	HeadRepository struct {
		Name string `json:"name"`
	} `json:"headRepository"`
	HeadRepositoryOwner struct {
		Login string `json:"login"`
	} `json:"headRepositoryOwner"`
	IsCrossRepository bool `json:"isCrossRepository"`
}

// BranchPullRequestWithDetails returns the newest pull request whose head is
// branch in headRepository ("owner/name"), with its checks and deployments.
// Pull requests from other repositories that reuse the branch name are
// ignored; with an empty headRepository only same-repository pull requests
// count. Results are cached for pullRequestCacheTTL to throttle gh calls.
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
	pr, found, err := c.findBranchPullRequest(ctx, root, branch, headRepository)
	if err != nil {
		return BranchPullRequestStatus{}, err
	}
	status := BranchPullRequestStatus{Found: false, Branch: branch}
	if found {
		status = c.branchPullRequestWithDetails(ctx, root, branch, pr)
	}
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

// findBranchPullRequest lists the newest pull requests named after branch and
// returns the first one whose head lives in headRepository.
func (c *Client) findBranchPullRequest(
	ctx context.Context,
	root string,
	branch string,
	headRepository string,
) (ghBranchPullRequest, bool, error) {
	out, err := c.ghCommand(ctx, root,
		"pr", "list",
		"--head", branch,
		"--state", "all",
		"--limit", strconv.Itoa(branchPullRequestListLimit),
		"--json", branchPullRequestFields,
	)
	if err != nil {
		return ghBranchPullRequest{}, false, err
	}
	prs := make([]ghBranchPullRequest, 0)
	if err := json.Unmarshal([]byte(out), &prs); err != nil {
		return ghBranchPullRequest{}, false, apperror.New(apperror.ToolUnavailable, "failed to parse gh pr list output")
	}
	for _, pr := range prs {
		if pr.headIsIn(headRepository) {
			return pr, true, nil
		}
	}
	return ghBranchPullRequest{}, false, nil
}

// headIsIn reports whether the pull request's head branch lives in
// headRepository ("owner/name"); an empty headRepository accepts only pull
// requests opened from the base repository itself.
func (pr ghBranchPullRequest) headIsIn(headRepository string) bool {
	if headRepository == "" {
		return !pr.IsCrossRepository
	}
	owner := pr.HeadRepositoryOwner.Login
	name := pr.HeadRepository.Name
	return owner != "" && name != "" && strings.EqualFold(owner+"/"+name, headRepository)
}

// branchPullRequestWithDetails adds checks and deployments to a found pull
// request; either lookup failing leaves that list empty.
func (c *Client) branchPullRequestWithDetails(
	ctx context.Context,
	root string,
	branch string,
	pr ghBranchPullRequest,
) BranchPullRequestStatus {
	logger := log.With().Str("root", root).Str("branch", branch).Int("pr", pr.Number).Logger()
	checks, err := c.getPullRequestChecks(ctx, root, pr.Number, pr.HeadRefOID)
	if err != nil {
		logger.Warn().Err(err).Msg("pr detail: failed to fetch checks, continuing without")
		checks = []PullRequestCheck{}
	}
	deployments, err := c.getPullRequestDeployments(ctx, root, pr.HeadRefOID)
	if err != nil {
		logger.Warn().Err(err).Msg("pr detail: failed to fetch deployments, continuing without")
		deployments = []PullRequestDeployment{}
	}
	return BranchPullRequestStatus{
		Found:          true,
		Branch:         branch,
		Number:         pr.Number,
		Title:          pr.Title,
		URL:            pr.URL,
		State:          pr.State,
		ReviewDecision: pr.ReviewDecision,
		IsDraft:        pr.IsDraft,
		MergedAt:       pr.MergedAt,
		HeadRefName:    pr.HeadRefName,
		BaseRefName:    pr.BaseRefName,
		Checks:         checks,
		Deployments:    deployments,
	}
}
