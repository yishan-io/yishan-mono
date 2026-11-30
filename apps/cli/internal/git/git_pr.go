package git

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
)

type ghRepo struct {
	NameWithOwner string `json:"nameWithOwner"`
}

func (s *GitService) getRepoNameWithOwner(ctx context.Context, root string) (string, error) {
	repo := ghRepo{}
	if err := s.ghJSON(ctx, root, &repo, "api", "repos/{owner}/{repo}"); err != nil {
		return "", err
	}
	return strings.TrimSpace(repo.NameWithOwner), nil
}

func (s *GitService) BranchPullRequest(
	ctx context.Context,
	root string,
	branch string,
) (GitBranchPullRequestStatus, error) {
	return s.branchPullRequest(ctx, root, branch, false, true)
}

func (s *GitService) BranchPullRequestLite(
	ctx context.Context,
	root string,
	branch string,
) (GitBranchPullRequestStatus, error) {
	return s.branchPullRequest(ctx, root, branch, false, false)
}

// BranchPullRequestWithDetails returns the PR for the given branch including
// checks and deployments. The PR list lookup respects the 30-second cache to
// throttle gh CLI calls, but checks are always fetched fresh.
func (s *GitService) BranchPullRequestWithDetails(
	ctx context.Context,
	root string,
	branch string,
) (GitBranchPullRequestStatus, error) {
	return s.branchPullRequest(ctx, root, branch, false, true)
}

func (s *GitService) RefreshBranchPullRequest(
	ctx context.Context,
	root string,
	branch string,
) (GitBranchPullRequestStatus, error) {
	return s.branchPullRequest(ctx, root, branch, true, true)
}

func (s *GitService) branchPullRequest(
	ctx context.Context,
	root string,
	branch string,
	refresh bool,
	includeDetails bool,
) (GitBranchPullRequestStatus, error) {
	branchName := strings.TrimSpace(branch)
	if branchName == "" {
		return GitBranchPullRequestStatus{}, apperror.New(apperror.InvalidParams, "branch is required")
	}

	cacheKey := root + "\n" + branchName
	if !refresh {
		s.mu.RLock()
		entry, ok := s.branchPullRequestCache[cacheKey]
		s.mu.RUnlock()
		if ok && time.Since(entry.at) < branchPullRequestCacheTTL {
			return entry.data, nil
		}
	}

	if refresh {
		s.mu.Lock()
		delete(s.branchPullRequestCache, cacheKey)
		s.mu.Unlock()
	}

	out, err := s.ghCommand(ctx, root,
		"pr", "list",
		"--head", branchName,
		"--state", "all",
		"--limit", "1",
		"--json", "number,title,url,state,reviewDecision,isDraft,mergedAt,headRefName,baseRefName,headRefOid",
	)
	if err != nil {
		return GitBranchPullRequestStatus{}, err
	}

	type ghPullRequest struct {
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
	}

	prs := make([]ghPullRequest, 0)
	if err := json.Unmarshal([]byte(out), &prs); err != nil {
		return GitBranchPullRequestStatus{}, apperror.New(apperror.ToolUnavailable, "failed to parse gh pr list output")
	}

	if len(prs) == 0 {
		status := GitBranchPullRequestStatus{Found: false, Branch: branchName}
		s.mu.Lock()
		s.branchPullRequestCache[cacheKey] = branchPullRequestCacheEntry{data: status, at: time.Now()}
		s.mu.Unlock()
		return status, nil
	}

	pr := prs[0]
	checks := []GitPullRequestCheck{}
	deployments := []GitPullRequestDeployment{}
	if includeDetails {
		checks, err = s.getPullRequestChecks(ctx, root, pr.Number, pr.HeadRefOID)
		if err != nil {
			log.Warn().
				Err(err).
				Str("root", root).
				Str("branch", branchName).
				Int("pr", pr.Number).
				Msg("pr detail: failed to fetch checks, continuing without")
			checks = []GitPullRequestCheck{}
		}
		deployments, err = s.getPullRequestDeployments(ctx, root, pr.HeadRefOID)
		if err != nil {
			log.Warn().
				Err(err).
				Str("root", root).
				Str("branch", branchName).
				Int("pr", pr.Number).
				Msg("pr detail: failed to fetch deployments, continuing without")
			deployments = []GitPullRequestDeployment{}
		}
	}
	status := GitBranchPullRequestStatus{
		Found:          true,
		Branch:         branchName,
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

	s.mu.Lock()
	s.branchPullRequestCache[cacheKey] = branchPullRequestCacheEntry{data: status, at: time.Now()}
	s.mu.Unlock()
	return status, nil
}

func (s *GitService) getPullRequestChecks(
	ctx context.Context,
	root string,
	prNumber int,
	headRefOID string,
) ([]GitPullRequestCheck, error) {
	// Use the GitHub REST API to get check runs with correct html_url links.
	// gh pr checks --json only provides marketplace/app links, not check run URLs.
	if strings.TrimSpace(headRefOID) != "" {
		type ghCheckRun struct {
			Name       string `json:"name"`
			Status     string `json:"status"`
			Conclusion string `json:"conclusion"`
			HTMLURL    string `json:"html_url"`
		}
		type ghCheckRunsResponse struct {
			CheckRuns []ghCheckRun `json:"check_runs"`
		}

		var resp ghCheckRunsResponse
		if err := s.ghJSON(ctx, root, &resp,
			"api", fmt.Sprintf("repos/{owner}/{repo}/commits/%s/check-runs", headRefOID),
		); err == nil && len(resp.CheckRuns) > 0 {
			result := make([]GitPullRequestCheck, 0, len(resp.CheckRuns))
			for _, run := range resp.CheckRuns {
				state := run.Conclusion
				if state == "" {
					state = run.Status
				}
				result = append(result, GitPullRequestCheck{
					Name:  run.Name,
					State: strings.ToUpper(state),
					URL:   run.HTMLURL,
				})
			}
			return result, nil
		}
	}

	// Fall back to gh pr checks if headRefOID is empty or API call failed.
	type ghCheck struct {
		Name        string `json:"name"`
		Workflow    string `json:"workflow"`
		State       string `json:"state"`
		Description string `json:"description"`
		Link        string `json:"link"`
	}

	checks := make([]ghCheck, 0)
	if err := s.ghJSON(ctx, root, &checks,
		"pr", "checks", fmt.Sprintf("%d", prNumber),
		"--required=false",
		"--json", "name,workflow,state,description,link",
	); err != nil {
		// "no checks reported" is not a real error — the PR simply has
		// no CI checks configured. Treat it as an empty result.
		if strings.Contains(strings.ToLower(err.Error()), "no checks reported") {
			return []GitPullRequestCheck{}, nil
		}
		return nil, err
	}

	result := make([]GitPullRequestCheck, 0, len(checks))
	for _, check := range checks {
		result = append(result, GitPullRequestCheck{
			Name:        check.Name,
			Workflow:    check.Workflow,
			State:       check.State,
			Description: check.Description,
			URL:         check.Link,
		})
	}
	return result, nil
}

func (s *GitService) getPullRequestDeployments(
	ctx context.Context,
	root string,
	headRefOID string,
) ([]GitPullRequestDeployment, error) {
	if strings.TrimSpace(headRefOID) == "" {
		return []GitPullRequestDeployment{}, nil
	}

	repoNameWithOwner, err := s.getRepoNameWithOwner(ctx, root)
	if err != nil {
		return nil, err
	}
	if repoNameWithOwner == "" {
		return []GitPullRequestDeployment{}, nil
	}

	type ghDeployment struct {
		ID              int64  `json:"id"`
		Environment     string `json:"environment"`
		Description     string `json:"description"`
		OriginalPayload string `json:"original_payload"`
		CreatedAt       string `json:"created_at"`
		UpdatedAt       string `json:"updated_at"`
	}

	deployments := make([]ghDeployment, 0)
	if err := s.ghJSON(ctx, root, &deployments,
		"api",
		fmt.Sprintf("repos/%s/deployments", repoNameWithOwner),
		"-f", "sha="+headRefOID,
		"-f", "per_page=20",
	); err != nil {
		return nil, err
	}

	result := make([]GitPullRequestDeployment, len(deployments))
	errs := make([]error, len(deployments))

	// Fetch each deployment's status concurrently with a semaphore of 4 to
	// avoid spawning too many gh subprocesses simultaneously.
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for i, deployment := range deployments {
		wg.Add(1)
		go func(i int, d ghDeployment) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			status, envURL, statusDescription, err := s.getDeploymentStatus(ctx, root, repoNameWithOwner, d.ID)
			if err != nil {
				errs[i] = err
				return
			}
			result[i] = GitPullRequestDeployment{
				ID:              d.ID,
				Environment:     d.Environment,
				State:           status,
				Description:     coalesceNonEmpty(statusDescription, d.Description),
				EnvironmentURL:  envURL,
				CreatedAt:       d.CreatedAt,
				UpdatedAt:       d.UpdatedAt,
				OriginalPayload: d.OriginalPayload,
			}
		}(i, deployment)
	}
	wg.Wait()

	for _, err := range errs {
		if err != nil {
			return nil, err
		}
	}

	return result, nil
}

func (s *GitService) MergePullRequest(
	ctx context.Context,
	root string,
	prNumber int,
	method string,
	deleteBranch bool,
) (string, error) {
	repoNameWithOwner, err := s.getRepoNameWithOwner(ctx, root)
	if err != nil {
		return "", err
	}

	// When deleteBranch is requested we need the head branch name so we can
	// delete the remote ref via the API after the merge succeeds. Fetch it
	// before merging because the PR data may become unavailable afterwards.
	var headBranch string
	if deleteBranch && repoNameWithOwner != "" {
		headBranch, _ = s.getPullRequestHeadBranch(ctx, root, prNumber)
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
		out, err = s.ghCommand(ctx, root, args...)
	} else {
		args = append(args, "--repo", repoNameWithOwner)
		out, err = s.ghCommand(ctx, os.TempDir(), args...)
	}
	if err != nil {
		return "", err
	}

	if deleteBranch && repoNameWithOwner != "" && headBranch != "" {
		if delErr := s.deleteRemoteBranch(ctx, root, repoNameWithOwner, headBranch); delErr != nil {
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
func (s *GitService) getPullRequestHeadBranch(ctx context.Context, root string, prNumber int) (string, error) {
	type prView struct {
		HeadRefName string `json:"headRefName"`
	}
	var pr prView
	if err := s.ghJSON(ctx, root, &pr,
		"pr", "view", fmt.Sprintf("%d", prNumber),
		"--json", "headRefName",
	); err != nil {
		return "", err
	}
	return strings.TrimSpace(pr.HeadRefName), nil
}

// deleteRemoteBranch deletes a branch on the remote repository via the GitHub API.
func (s *GitService) deleteRemoteBranch(
	ctx context.Context,
	root string,
	repoNameWithOwner string,
	branch string,
) error {
	_, err := s.ghCommand(ctx, root,
		"api", "--method", "DELETE", "--silent",
		fmt.Sprintf("repos/%s/git/refs/heads/%s", repoNameWithOwner, branch),
	)
	return err
}

func (s *GitService) ClosePullRequest(ctx context.Context, root string, prNumber int) (string, error) {
	return s.ghCommand(ctx, root, "pr", "close", fmt.Sprintf("%d", prNumber))
}

func (s *GitService) getDeploymentStatus(
	ctx context.Context,
	root string,
	repo string,
	deploymentID int64,
) (state string, environmentURL string, description string, err error) {
	type ghDeploymentStatus struct {
		State          string `json:"state"`
		EnvironmentURL string `json:"environment_url"`
		Description    string `json:"description"`
	}

	statuses := make([]ghDeploymentStatus, 0)
	err = s.ghJSON(ctx, root, &statuses,
		"api",
		fmt.Sprintf("repos/%s/deployments/%d/statuses", repo, deploymentID),
		"-f", "per_page=1",
	)
	if err != nil {
		return "", "", "", err
	}
	if len(statuses) == 0 {
		return "", "", "", nil
	}
	return statuses[0].State, statuses[0].EnvironmentURL, statuses[0].Description, nil
}
