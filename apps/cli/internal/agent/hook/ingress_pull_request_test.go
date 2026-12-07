package hook

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

type recordingWatcher struct {
	watched []rpc.WorkspaceWatchPullRequestParams
}

func (w *recordingWatcher) WatchPullRequest(
	_ context.Context, req rpc.WorkspaceWatchPullRequestParams,
) (workspace.TrackedPullRequest, error) {
	w.watched = append(w.watched, req)
	return workspace.TrackedPullRequest{}, nil
}

func claudeBashInput(t *testing.T, command string, stdout string) string {
	t.Helper()
	data, err := json.Marshal(map[string]any{
		"session_id": "claude-session", "hook_event_name": "PostToolUse", "tool_name": "Bash",
		"tool_input": map[string]any{"command": command}, "tool_response": map[string]any{"stdout": stdout},
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestServeAgentHookTracksPullRequestsClaudeOpens(t *testing.T) {
	watcher := &recordingWatcher{}
	ingress := NewIngress(IngressDeps{Events: eventbus.NewHub(), PullRequests: watcher})
	ingress.register = func(run func()) { run() }

	for _, command := range []string{"gh pr create --fill", "gh pr view 42"} {
		response := postHookPayload(t, ingress, map[string]any{
			"agent": "claude", "rawEventType": "PullRequestCreated", "workspaceId": "ws-1", "tabId": "tab-1",
			"paneId": "pane-1", "payloadRaw": claudeBashInput(t, command, "https://github.com/acme/app/pull/42\n"),
		})
		if response.Code != http.StatusAccepted {
			t.Fatalf("%s: status %d", command, response.Code)
		}
	}

	if len(watcher.watched) != 1 {
		t.Fatalf("expected only the created pull request tracked, got %+v", watcher.watched)
	}
	got := watcher.watched[0]
	if got.WorkspaceID != "ws-1" || got.Reference != "https://github.com/acme/app/pull/42" || got.Source != "agent" ||
		got.OriginTabID != "tab-1" || got.OriginSessionID != "claude-session" {
		t.Fatalf("unexpected registration %+v", got)
	}
}
