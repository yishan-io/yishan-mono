package pullrequest

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// Caller calls the daemon.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend tracks pull requests through a daemon reached over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func (b RPCBackend) Watch(
	ctx context.Context, req rpc.WorkspaceWatchPullRequestParams,
) (workspace.TrackedPullRequest, error) {
	var tracked workspace.TrackedPullRequest
	err := b.Caller.CallContext(ctx, rpc.MethodWorkspaceWatchPullRequest, req, &tracked)
	return tracked, err
}

func (b RPCBackend) Unwatch(
	ctx context.Context, req rpc.WorkspaceUnwatchPullRequestParams,
) (workspace.PullRequest, error) {
	var result struct {
		PullRequest workspace.PullRequest `json:"pullRequest"`
	}
	err := b.Caller.CallContext(ctx, rpc.MethodWorkspaceUnwatchPullRequest, req, &result)
	return result.PullRequest, err
}

func (b RPCBackend) Feedback(ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams) (string, error) {
	var result struct {
		Prompt string `json:"prompt"`
	}
	err := b.Caller.CallContext(ctx, rpc.MethodWorkspaceReadPullRequestFeedback, req, &result)
	return result.Prompt, err
}
