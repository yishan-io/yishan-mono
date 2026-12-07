// Package pullrequest is the tools an agent tracks pull requests with, and the
// Yishan agent's detection of pull requests it opens with `gh pr create`.
// Tracked pull requests appear in the workspace's PR panel, which follows
// their checks, reviews and state.
package pullrequest

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// Backend tracks pull requests on workspaces.
type Backend interface {
	Watch(ctx context.Context, req rpc.WorkspaceWatchPullRequestParams) (workspace.TrackedPullRequest, error)
	Unwatch(ctx context.Context, req rpc.WorkspaceUnwatchPullRequestParams) (workspace.PullRequest, error)
	// Feedback returns a pull request's open feedback as a prompt.
	Feedback(ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams) (string, error)
}

// Origin is where the tools run: the workspace they track pull requests on,
// and the terminal tab or agent session recorded as the pull request's origin.
type Origin struct {
	WorkspaceID string
	TabID       string
	SessionID   string
}

// Extension registers the pull request tools for a Yishan agent session
// working in sc, and tracks the pull requests the session opens with
// `gh pr create`. A session without a workspace gets neither.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	origin := Origin{WorkspaceID: sc.WorkspaceID, SessionID: sc.SessionID}
	return extension.NamedInlineExtension{
		Name:   "pullrequest",
		Hidden: true,
		Factory: func(api extension.API) error {
			if origin.WorkspaceID == "" {
				return nil
			}
			for _, definition := range Tools(backend, origin) {
				api.RegisterTool(definition)
			}
			detect := detector{backend: backend, origin: origin, register: func(run func()) { go run() }}
			api.OnToolResult(detect.onToolResult)
			return nil
		},
	}
}
