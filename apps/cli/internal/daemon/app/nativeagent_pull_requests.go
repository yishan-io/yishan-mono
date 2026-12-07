package app

import (
	"context"

	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
	"yishan/apps/cli/internal/rpc"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// agentPullRequests lets the Yishan agent's pull request tools call the
// workspace service directly.
type agentPullRequests struct {
	workspaces *workspacesvc.Service
}

var _ pullrequest.Backend = agentPullRequests{}

func (a agentPullRequests) Opened(ctx context.Context, req rpc.WorkspacePullRequestOpenedParams) error {
	_, err := a.workspaces.PullRequestOpened(ctx, req)
	return err
}

func (a agentPullRequests) Feedback(
	ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams,
) (string, error) {
	result, err := a.workspaces.ReadPullRequestFeedback(ctx, req)
	return result.Prompt, err
}
