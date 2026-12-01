package service

import (
	"context"
	"strings"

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
	workspaceID := strings.TrimSpace(req.WorkspaceID)
	if workspaceID == "" {
		return ListPullRequestsResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "workspaceId is required")
	}
	if s.deps.PullRequests == nil {
		return ListPullRequestsResult{}, errLocalDatabase()
	}
	stored, err := s.deps.PullRequests.ListPRsByWorkspace(ctx, workspaceID)
	if err != nil {
		return ListPullRequestsResult{}, err
	}
	return ListPullRequestsResult{PullRequests: stored}, nil
}
