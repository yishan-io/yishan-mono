package pullrequest

import (
	"context"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

type recordingBackend struct {
	watched  []rpc.WorkspaceWatchPullRequestParams
	feedback []rpc.WorkspaceReadPullRequestFeedbackParams
}

func (b *recordingBackend) Watch(
	_ context.Context, req rpc.WorkspaceWatchPullRequestParams,
) (workspace.TrackedPullRequest, error) {
	b.watched = append(b.watched, req)
	return workspace.TrackedPullRequest{}, nil
}

func (b *recordingBackend) Unwatch(
	context.Context,
	rpc.WorkspaceUnwatchPullRequestParams,
) (workspace.PullRequest, error) {
	return workspace.PullRequest{}, nil
}

func (b *recordingBackend) Feedback(_ context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams) (string, error) {
	b.feedback = append(b.feedback, req)
	return "Review feedback on pull request acme/app#42", nil
}

// sessionBashResult is a bash result as a PiG session emits it: a
// CustomToolResultEvent whose content blocks are maps.
func sessionBashResult(command string, output string, isError bool) extension.CustomToolResultEvent {
	return extension.CustomToolResultEvent{
		Type: "tool_result", ToolName: "bash", Input: map[string]any{"command": command},
		Content: []any{map[string]any{"type": "text", "text": output}}, IsError: isError,
	}
}

func bashToolResult(command string, output string, isError bool) extension.BashToolResultEvent {
	event := extension.BashToolResultEvent{ToolName: "bash"}
	event.Input = map[string]any{"command": command}
	event.Content = []any{ai.TextContent{Text: output}}
	event.IsError = isError
	return event
}

func TestDetector_RegistersPullRequestsOpenedWithGhPrCreate(t *testing.T) {
	backend := &recordingBackend{}
	d := detector{backend: backend, origin: Origin{WorkspaceID: "ws-1", SessionID: "session-1"},
		register: func(run func()) { run() }}
	for _, event := range []extension.ToolResultEvent{
		sessionBashResult("gh pr create --fill", "https://github.com/acme/app/pull/42\n", false),
		bashToolResult("gh pr create --fill", "https://github.com/acme/app/pull/45\n", false),
		sessionBashResult("gh pr create --fill", "https://github.com/acme/app/pull/43\n", true),
		sessionBashResult("gh pr view 44", "https://github.com/acme/app/pull/44\n", false),
		extension.CustomToolResultEvent{ToolName: "read", Input: map[string]any{"command": "gh pr create"},
			Content: []any{map[string]any{"type": "text", "text": "https://github.com/acme/app/pull/46"}}},
	} {
		result, err := d.onToolResult(context.Background(), event)
		if err != nil || result.Content != nil || result.Details != nil || result.IsError != nil {
			t.Fatalf("the detector must leave results unchanged, got %+v, %v", result, err)
		}
	}
	if len(backend.watched) != 2 || backend.watched[1].Reference != "https://github.com/acme/app/pull/45" {
		t.Fatalf("expected #42 and #45 registered, got %+v", backend.watched)
	}
	got := backend.watched[0]
	if got.Reference != "https://github.com/acme/app/pull/42" || got.Source != "agent" ||
		got.WorkspaceID != "ws-1" || got.OriginSessionID != "session-1" {
		t.Fatalf("unexpected registration %+v", got)
	}
}
