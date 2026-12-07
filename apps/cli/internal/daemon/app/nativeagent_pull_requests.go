package app

import (
	"context"

	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// agentPullRequests lets the Yishan agent's pull request tools call the
// workspace service directly.
type agentPullRequests struct {
	workspaces *workspacesvc.Service
}

var _ pullrequest.Backend = agentPullRequests{}

func (a agentPullRequests) Watch(
	ctx context.Context, req rpc.WorkspaceWatchPullRequestParams,
) (workspace.TrackedPullRequest, error) {
	return a.workspaces.WatchPullRequest(ctx, req)
}

func (a agentPullRequests) Unwatch(
	ctx context.Context, req rpc.WorkspaceUnwatchPullRequestParams,
) (workspace.PullRequest, error) {
	result, err := a.workspaces.UnwatchPullRequest(ctx, req)
	return result.PullRequest, err
}

func (a agentPullRequests) Feedback(
	ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams,
) (string, error) {
	result, err := a.workspaces.ReadPullRequestFeedback(ctx, req)
	return result.Prompt, err
}
