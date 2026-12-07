// Package pullrequest is the tool an agent reads its pull request's feedback
// with, and the Yishan agent's detection of the pull request it opens with
// `gh pr create`. The workspace's PR panel follows that pull request's
// checks, reviews and state.
package pullrequest

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/rpc"
)

// Backend is the daemon's side of a workspace's pull request.
type Backend interface {
	// Opened says the agent opened a pull request in its workspace.
	Opened(ctx context.Context, req rpc.WorkspacePullRequestOpenedParams) error
	// Feedback returns a pull request's open feedback as a prompt.
	Feedback(ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams) (string, error)
}

// Origin is where the tools run: the workspace, and the terminal tab or agent
// session recorded as the origin of the pull request the agent opens.
type Origin struct {
	WorkspaceID string
	TabID       string
	SessionID   string
}

// Extension registers the pull request tool for a Yishan agent session
// working in sc, and reports the pull request the session opens with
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
