package pr

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
)

// Git query flow. The tracker talks to git only through the resolver hooks
// wired in New (branchResolver / targetResolver / inspectResolver /
// detailResolver), so tests and alternate providers can substitute their own
// queries. No storage and no event publication happens here beyond the
// instance/PR state transition in setRefreshedWorkspacePullRequest.

// refreshWorkspace resolves the current branch and pull request for one
// workspace and applies the result to the instance registry. Tracking is
// disabled (active entry removed) when the workspace cannot be on a branch or
// its provider has no PR support; a missing PR only clears the bound record
// and keeps the workspace active for future detection.
func (t *Tracker) refreshWorkspace(ws workspace.Workspace) error {
	ctx, cancel := t.jobContext()
	defer cancel()

	// Probes watch what this refresh looks up; nothing until it gets there.
	t.recordLookup(ws.ID, "", "")
	branch, ok, err := t.resolveRefreshBranch(ctx, ws)
	if err != nil || !ok {
		return err
	}
	headRepository, ok, err := t.resolveHeadRepository(ctx, ws, branch)
	if err != nil || !ok {
		return err
	}
	t.recordLookup(ws.ID, branch, headRepository)
	pr, err := t.detailResolver(ctx, ws.Path, branch, headRepository)
	if err != nil {
		return t.handlePullRequestLookupError(ws, branch, err)
	}
	t.applyPullRequestLookup(ws, branch, pr)
	return nil
}

// resolveRefreshBranch returns the workspace's current branch. It returns
// ok=false after applying the result itself when there is no branch to look
// up: a detached HEAD clears the PR and keeps tracking, and a workspace that
// cannot be on a branch stops tracking.
func (t *Tracker) resolveRefreshBranch(ctx context.Context, ws workspace.Workspace) (string, bool, error) {
	logger := refreshLogger(ws)
	branch, err := t.branchResolver(ctx, ws.Path)
	if errors.Is(err, git.ErrNotOnBranch) {
		t.setRefreshedWorkspacePullRequest(ws, nil, false)
		logger.Debug().Err(err).Msg("workspace PR refresh disabled tracking because branch could not be resolved")
		return "", false, nil
	}
	if err != nil {
		logger.Warn().Err(err).Msg("workspace PR refresh failed to resolve branch")
		return "", false, err
	}
	logger.Debug().Str("branch", branch).Msg("workspace PR refresh resolved branch")
	if branch == "" || branch == "HEAD" {
		t.setRefreshedWorkspacePullRequest(ws, nil, true)
		logger.Debug().Msg("workspace PR refresh cleared PR because branch is empty or detached")
		return "", false, nil
	}
	return branch, true, nil
}

// resolveHeadRepository returns the "owner/name" repository the branch is
// pushed to, so pull requests from forks that reuse the branch name are not
// bound. The remote's default branch has no pull request of its own: its PR is
// cleared without asking GitHub (ok=false), and tracking continues so a later
// branch switch is picked up.
func (t *Tracker) resolveHeadRepository(
	ctx context.Context,
	ws workspace.Workspace,
	branch string,
) (string, bool, error) {
	logger := refreshLogger(ws).With().Str("branch", branch).Logger()
	target, err := t.targetResolver(ctx, ws.Path, branch)
	if err != nil {
		logger.Warn().Err(err).Msg("workspace PR refresh failed to resolve push target")
		return "", false, err
	}
	if target.DefaultBranch != "" && branch == target.DefaultBranch {
		t.setRefreshedWorkspacePullRequest(ws, nil, true)
		logger.Debug().Msg("workspace PR refresh skipped lookup on the default branch")
		return "", false, nil
	}
	return git.RemoteRepository(target.RemoteURL), true, nil
}

// handlePullRequestLookupError stops tracking repositories without pull
// request support and reports every other lookup failure.
func (t *Tracker) handlePullRequestLookupError(ws workspace.Workspace, branch string, err error) error {
	logger := refreshLogger(ws).With().Str("branch", branch).Logger()
	if errors.Is(err, github.ErrUnsupportedRepository) {
		t.setRefreshedWorkspacePullRequest(ws, nil, false)
		logger.Debug().Err(err).Msg("workspace PR refresh disabled tracking for repository without PR support")
		return nil
	}
	logger.Warn().Err(err).Msg("workspace PR refresh failed to resolve pull request")
	return err
}

// applyPullRequestLookup binds the found pull request, or clears the bound one
// when the branch has none. A merged pull request ends tracking.
func (t *Tracker) applyPullRequestLookup(ws workspace.Workspace, branch string, pr github.BranchPullRequestStatus) {
	logger := refreshLogger(ws).With().Str("branch", branch).Logger()
	if !pr.Found {
		t.setRefreshedWorkspacePullRequest(ws, nil, true)
		logger.Debug().Msg("workspace PR refresh found no pull request")
		return
	}
	bound := boundPullRequest(pr)
	t.setRefreshedWorkspacePullRequest(ws, bound, !bound.Complete)
	logger.Debug().
		Int("pullRequestNumber", pr.Number).
		Str("pullRequestStatus", bound.Status).
		Bool("complete", bound.Complete).
		Msg("workspace PR refresh synced pull request")
}

func boundPullRequest(pr github.BranchPullRequestStatus) *workspace.PullRequest {
	status := normalizeWorkspacePullRequestStatus(pr)
	return &workspace.PullRequest{
		Number:                  pr.Number,
		NameWithOwner:           pullRequestNameWithOwner(pr),
		Title:                   pr.Title,
		URL:                     pr.URL,
		Branch:                  pr.HeadRefName,
		BaseBranch:              pr.BaseRefName,
		GitHubState:             pr.State,
		Status:                  status,
		ReviewDecision:          pr.ReviewDecision,
		IsDraft:                 pr.IsDraft,
		Complete:                status == "merged",
		UpdatedAt:               nowRFC3339Nano(),
		HeadSHA:                 pr.HeadSHA,
		Mergeable:               pr.Mergeable,
		MergeStateStatus:        pr.MergeStateStatus,
		UnresolvedReviewThreads: pr.UnresolvedReviewThreads,
		CommentCount:            pr.CommentCount,
		LatestReviews:           pr.LatestReviews,
		Checks:                  pr.Checks,
		Deployments:             pr.Deployments,
	}
}

func pullRequestNameWithOwner(pr github.BranchPullRequestStatus) string {
	if pr.NameWithOwner != "" {
		return pr.NameWithOwner
	}
	return github.NameWithOwnerFromURL(pr.URL)
}

func refreshLogger(ws workspace.Workspace) zerolog.Logger {
	return log.With().Str("workspaceId", ws.ID).Str("path", ws.Path).Logger()
}

// setRefreshedWorkspacePullRequest applies a resolved PR state to the instance
// registry, publishes the typed update on meaningful change, maintains the
// active-tracking set, and hands persistence to the background hooks.
func (t *Tracker) setRefreshedWorkspacePullRequest(
	ws workspace.Workspace,
	pr *workspace.PullRequest,
	keepActive bool,
) {
	previousPullRequest, didApply := t.applyRefreshedPullRequest(ws, pr, keepActive)
	if !didApply {
		return
	}

	if prMeaningfullyChanged(previousPullRequest, pr) && t.onPullRequestUpdated != nil {
		t.onPullRequestUpdated(UpdatedEvent{
			WorkspaceID:           ws.ID,
			WorkspaceWorktreePath: ws.Path,
			PullRequest:           pr,
		})
	}

	// Persist only meaningful PR changes; UpdatedAt differs on every refresh.
	if pr != nil && prMeaningfullyChanged(previousPullRequest, pr) {
		go t.persistPullRequest(ws.ID, pr)
	}
	if pr == nil && previousPullRequest != nil {
		go t.resolvePullRequest(ws.ID, previousPullRequest)
	}
}

func (t *Tracker) applyRefreshedPullRequest(
	ws workspace.Workspace,
	pr *workspace.PullRequest,
	keepActive bool,
) (*workspace.PullRequest, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()

	trackedWorkspace, isTracked := t.active[ws.ID]
	currentWorkspace, isOpen := t.instances.Get(ws.ID)
	if !isTrackedRefreshWorkspace(ws, trackedWorkspace, currentWorkspace, isTracked, isOpen) {
		return nil, false
	}
	previousPullRequest := currentWorkspace.PullRequest
	if err := t.instances.SetPullRequest(ws.ID, pr); err != nil {
		return nil, false
	}
	if keepActive {
		ws.PullRequest = pr
		t.active[ws.ID] = ws
	} else {
		delete(t.active, ws.ID)
	}
	return previousPullRequest, true
}

func isTrackedRefreshWorkspace(
	refreshed, tracked, current workspace.Workspace,
	isTracked, isOpen bool,
) bool {
	return isTracked && isOpen &&
		tracked.Path == refreshed.Path && tracked.Kind != workspace.KindFolder &&
		current.Path == refreshed.Path && current.Kind != workspace.KindFolder
}

// setWorkspacePullRequest clears state for an ineligible workspace before it
// enters the active tracking set. Unlike a refresh result, this transition
// does not require active tracking.
func (t *Tracker) setWorkspacePullRequest(ws workspace.Workspace, pr *workspace.PullRequest, keepActive bool) {
	previousPullRequest := ws.PullRequest
	if err := t.instances.SetPullRequest(ws.ID, pr); err != nil {
		return
	}
	if prMeaningfullyChanged(previousPullRequest, pr) && t.onPullRequestUpdated != nil {
		t.onPullRequestUpdated(UpdatedEvent{
			WorkspaceID:           ws.ID,
			WorkspaceWorktreePath: ws.Path,
			PullRequest:           pr,
		})
	}

	t.mu.Lock()
	defer t.mu.Unlock()
	if keepActive {
		if _, ok := t.active[ws.ID]; ok {
			ws.PullRequest = pr
			t.active[ws.ID] = ws
		}
	} else {
		delete(t.active, ws.ID)
	}

	if pr != nil && prMeaningfullyChanged(previousPullRequest, pr) {
		go t.persistPullRequest(ws.ID, pr)
	}
	if pr == nil && previousPullRequest != nil {
		go t.resolvePullRequest(ws.ID, previousPullRequest)
	}
}
