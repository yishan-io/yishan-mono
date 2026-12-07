package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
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

// GetPullRequestResult is a workspace's pull request, absent without one.
type GetPullRequestResult struct {
	PullRequest *workspace.PullRequest `json:"pullRequest,omitempty"`
	// GitHubStatus is why it cannot be read right now; absent while it can.
	GitHubStatus *workspace.GitHubStatus `json:"githubStatus,omitempty"`
}

// PullRequestOpened records that an agent opened a pull request in a
// workspace and refreshes the workspace's pull request.
func (s *Service) PullRequestOpened(_ context.Context, req rpc.WorkspacePullRequestOpenedParams) (struct{}, error) {
	if req.WorkspaceID == "" || req.URL == "" {
		return struct{}{}, rpc.NewError(rpc.CodeInvalidParams, "workspaceId and url are required")
	}
	if s.deps.PRTracker == nil {
		return struct{}{}, nil
	}
	return struct{}{}, s.deps.PRTracker.Opened(req.WorkspaceID, req.URL, req.OriginTabID, req.OriginSessionID)
}

// GetPullRequest returns an open workspace's pull request as last read.
func (s *Service) GetPullRequest(
	_ context.Context, req rpc.WorkspaceGetPullRequestParams,
) (GetPullRequestResult, error) {
	ws, err := s.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return GetPullRequestResult{}, err
	}
	result := GetPullRequestResult{PullRequest: ws.PullRequest}
	if s.deps.PRTracker != nil {
		result.GitHubStatus = s.deps.PRTracker.Status(req.WorkspaceID)
	}
	return result, nil
}
