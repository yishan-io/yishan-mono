package service

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/rpc"
)

// ListPullRequests returns the pull requests the PR tracker has recorded for a
// workspace, newest detection first. History is read from the local store, so
// it is available for workspaces that are not currently open.
func (s *Service) ListPullRequests(
	ctx context.Context,
	req rpc.WorkspaceListPullRequestsParams,
) (rpc.WorkspaceListPullRequestsResult, error) {
	workspaceID := strings.TrimSpace(req.WorkspaceID)
	if workspaceID == "" {
		return rpc.WorkspaceListPullRequestsResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "workspaceId is required")
	}
	if s.deps.PullRequests == nil {
		return rpc.WorkspaceListPullRequestsResult{}, errLocalDatabase()
	}
	stored, err := s.deps.PullRequests.ListPRsByWorkspace(ctx, workspaceID)
	if err != nil {
		return rpc.WorkspaceListPullRequestsResult{}, err
	}
	records := make([]rpc.WorkspacePullRequestRecord, 0, len(stored))
	for _, pullRequest := range stored {
		records = append(records, rpc.WorkspacePullRequestRecord{
			ID: pullRequest.ID, WorkspaceID: pullRequest.WorkspaceID, OrganizationID: pullRequest.OrganizationID,
			PRID: pullRequest.PRID, Title: pullRequest.Title, URL: pullRequest.URL, Branch: pullRequest.Branch,
			BaseBranch: pullRequest.BaseBranch, State: pullRequest.State, Metadata: pullRequest.Metadata,
			DetectedAt: pullRequest.DetectedAt, ResolvedAt: pullRequest.ResolvedAt,
		})
	}
	return rpc.WorkspaceListPullRequestsResult{PullRequests: records}, nil
}
