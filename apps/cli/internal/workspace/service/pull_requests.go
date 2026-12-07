package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
)

// ListPullRequestsResult lists recorded pull requests, newest detection first.
type ListPullRequestsResult struct {
	PullRequests []workspace.PullRequestHistory `json:"pullRequests"`
}

// ListPullRequests returns the pull requests the PR tracker has recorded for a
// workspace, newest detection first. History is read from the local store, so
// it is available for workspaces that are not currently open.
func (s *Service) ListPullRequests(
	ctx context.Context,
	req rpc.WorkspaceListPullRequestsParams,
) (ListPullRequestsResult, error) {
	workspaceID := req.WorkspaceID
	if workspaceID == "" {
		return ListPullRequestsResult{}, rpc.NewError(rpc.CodeInvalidParams, "workspaceId is required")
	}
	if s.deps.PullRequestStore == nil {
		return ListPullRequestsResult{}, errLocalDatabase()
	}
	stored, err := s.deps.PullRequestStore.ListPRsByWorkspace(ctx, workspaceID)
	if err != nil {
		return ListPullRequestsResult{}, err
	}
	return ListPullRequestsResult{PullRequests: stored}, nil
}

// ListTrackedPullRequestsResult lists the pull requests a workspace tracks:
// its branch's first, then registered ones.
type ListTrackedPullRequestsResult struct {
	PullRequests []workspace.TrackedPullRequest `json:"pullRequests"`
	// GitHubStatus is why they cannot be read right now; absent while they can.
	GitHubStatus *workspace.GitHubStatus `json:"githubStatus,omitempty"`
}

// UnwatchPullRequestResult is the pull request no longer tracked.
type UnwatchPullRequestResult struct {
	PullRequest workspace.PullRequest `json:"pullRequest"`
}

// WatchPullRequest reads a pull request and tracks it on a workspace.
func (s *Service) WatchPullRequest(
	ctx context.Context, req rpc.WorkspaceWatchPullRequestParams,
) (workspace.TrackedPullRequest, error) {
	if req.WorkspaceID == "" || req.Reference == "" {
		return workspace.TrackedPullRequest{}, rpc.NewError(
			rpc.CodeInvalidParams,
			"workspaceId and reference are required",
		)
	}
	source := workspace.PullRequestSource(req.Source)
	switch source {
	case "":
		source = workspace.PullRequestSourceUser
	case workspace.PullRequestSourceAgent, workspace.PullRequestSourceUser:
	default:
		return workspace.TrackedPullRequest{}, rpc.NewError(rpc.CodeInvalidParams, "source must be agent or user")
	}
	if _, err := s.GetWorkspace(req.WorkspaceID); err != nil {
		return workspace.TrackedPullRequest{}, err
	}
	return s.deps.PRTracker.Watch(ctx, workspacepr.WatchRequest{
		WorkspaceID: req.WorkspaceID, Reference: req.Reference, Source: source,
		OriginTabID: req.OriginTabID, OriginSessionID: req.OriginSessionID,
	})
}

// UnwatchPullRequest stops tracking a registered pull request.
func (s *Service) UnwatchPullRequest(
	ctx context.Context, req rpc.WorkspaceUnwatchPullRequestParams,
) (UnwatchPullRequestResult, error) {
	if req.WorkspaceID == "" || req.Reference == "" {
		return UnwatchPullRequestResult{}, rpc.NewError(rpc.CodeInvalidParams, "workspaceId and reference are required")
	}
	pr, err := s.deps.PRTracker.Unwatch(ctx, req.WorkspaceID, req.Reference)
	if err != nil {
		return UnwatchPullRequestResult{}, err
	}
	return UnwatchPullRequestResult{PullRequest: pr}, nil
}

// ListTrackedPullRequests lists the pull requests an open workspace tracks.
func (s *Service) ListTrackedPullRequests(
	_ context.Context, req rpc.WorkspaceListTrackedPullRequestsParams,
) (ListTrackedPullRequestsResult, error) {
	if _, err := s.GetWorkspace(req.WorkspaceID); err != nil {
		return ListTrackedPullRequestsResult{}, err
	}
	return ListTrackedPullRequestsResult{
		PullRequests: s.deps.PRTracker.ListTracked(req.WorkspaceID),
		GitHubStatus: s.deps.PRTracker.Status(req.WorkspaceID),
	}, nil
}
