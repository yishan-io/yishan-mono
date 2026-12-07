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
	watched []rpc.WorkspaceWatchPullRequestParams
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

func bashResult(command string, output string, isError bool) extension.BashToolResultEvent {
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
		bashResult("gh pr create --fill", "https://github.com/acme/app/pull/42\n", false),
		bashResult("gh pr create --fill", "https://github.com/acme/app/pull/43\n", true),
		bashResult("gh pr view 44", "https://github.com/acme/app/pull/44\n", false),
		extension.CustomToolResultEvent{ToolName: "other"},
	} {
		result, err := d.onToolResult(context.Background(), event)
		if err != nil || result.Content != nil || result.Details != nil || result.IsError != nil {
			t.Fatalf("the detector must leave results unchanged, got %+v, %v", result, err)
		}
	}
	if len(backend.watched) != 1 {
		t.Fatalf("expected only #42 registered, got %+v", backend.watched)
	}
	got := backend.watched[0]
	if got.Reference != "https://github.com/acme/app/pull/42" || got.Source != "agent" ||
		got.WorkspaceID != "ws-1" || got.OriginSessionID != "session-1" {
		t.Fatalf("unexpected registration %+v", got)
	}
}
