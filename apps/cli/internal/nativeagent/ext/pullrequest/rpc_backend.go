package pullrequest

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Caller calls the daemon.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend reaches the daemon over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func (b RPCBackend) Opened(ctx context.Context, req rpc.WorkspacePullRequestOpenedParams) error {
	return b.Caller.CallContext(ctx, rpc.MethodWorkspacePullRequestOpened, req, nil)
}

func (b RPCBackend) Feedback(ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams) (string, error) {
	var result struct {
		Prompt string `json:"prompt"`
	}
	err := b.Caller.CallContext(ctx, rpc.MethodWorkspaceReadPullRequestFeedback, req, &result)
	return result.Prompt, err
}
