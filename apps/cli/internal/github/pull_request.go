package github

import (
	"context"
	"fmt"
	"os"
	"strings"
	"sync"

	"github.com/rs/zerolog/log"
)

type ghRepo struct {
	NameWithOwner string `json:"nameWithOwner"`
}

func (c *Client) getRepoNameWithOwner(ctx context.Context, root string) (string, error) {
	repo := ghRepo{}
	if err := c.ghJSON(ctx, root, &repo, "api", "repos/{owner}/{repo}"); err != nil {
		return "", err
	}
	return repo.NameWithOwner, nil
}

func (c *Client) getPullRequestChecks(
	ctx context.Context,
	root string,
	prNumber int,
	headRefOID string,
) ([]PullRequestCheck, error) {
	// Use the GitHub REST API to get check runs with correct html_url links.
	// gh pr checks --json only provides marketplace/app links, not check run URLs.
	if headRefOID != "" {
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
		if err := c.ghJSON(ctx, root, &resp,
			"api", fmt.Sprintf("repos/{owner}/{repo}/commits/%s/check-runs", headRefOID),
		); err == nil && len(resp.CheckRuns) > 0 {
			result := make([]PullRequestCheck, 0, len(resp.CheckRuns))
			for _, run := range resp.CheckRuns {
				state := run.Conclusion
				if state == "" {
					state = run.Status
				}
				result = append(result, PullRequestCheck{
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
	if err := c.ghJSON(ctx, root, &checks,
		"pr", "checks", fmt.Sprintf("%d", prNumber),
		"--required=false",
		"--json", "name,workflow,state,description,link",
	); err != nil {
		// "no checks reported" is not a real error — the PR simply has
		// no CI checks configured. Treat it as an empty result.
		if strings.Contains(strings.ToLower(err.Error()), "no checks reported") {
			return []PullRequestCheck{}, nil
		}
		return nil, err
	}

	result := make([]PullRequestCheck, 0, len(checks))
	for _, check := range checks {
		result = append(result, PullRequestCheck{
			Name:        check.Name,
			Workflow:    check.Workflow,
			State:       check.State,
			Description: check.Description,
			URL:         check.Link,
		})
	}
	return result, nil
}

func (c *Client) getPullRequestDeployments(
	ctx context.Context,
	root string,
	headRefOID string,
) ([]PullRequestDeployment, error) {
	if headRefOID == "" {
		return []PullRequestDeployment{}, nil
	}

	repoNameWithOwner, err := c.getRepoNameWithOwner(ctx, root)
	if err != nil {
		return nil, err
	}
	if repoNameWithOwner == "" {
		return []PullRequestDeployment{}, nil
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
	if err := c.ghJSON(ctx, root, &deployments,
		"api",
		fmt.Sprintf("repos/%s/deployments", repoNameWithOwner),
		"-f", "sha="+headRefOID,
		"-f", "per_page=20",
	); err != nil {
		return nil, err
	}

	result := make([]PullRequestDeployment, len(deployments))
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

			status, envURL, statusDescription, err := c.getDeploymentStatus(ctx, root, repoNameWithOwner, d.ID)
			if err != nil {
				errs[i] = err
				return
			}
			result[i] = PullRequestDeployment{
				ID:              d.ID,
				Environment:     d.Environment,
				State:           status,
				Description:     firstNonEmpty(statusDescription, d.Description),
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

func (c *Client) MergePullRequest(
	ctx context.Context,
	root string,
	prNumber int,
	method string,
	deleteBranch bool,
) (string, error) {
	repoNameWithOwner, err := c.getRepoNameWithOwner(ctx, root)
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

func (c *Client) getDeploymentStatus(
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
	err = c.ghJSON(ctx, root, &statuses,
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

// firstNonEmpty returns the first value that is not blank, trimmed.
func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
