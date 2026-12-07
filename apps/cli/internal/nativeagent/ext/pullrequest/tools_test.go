package pullrequest

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/rpc"
)

func TestFeedbackToolReadsTheWorkspacePullRequest(t *testing.T) {
	backend := &recordingBackend{}
	found := false
	for _, definition := range Tools(backend, Origin{WorkspaceID: "ws-1", SessionID: "session-1"}) {
		if definition.Name != "pr_feedback" {
			continue
		}
		found = true
		raw, _ := json.Marshal(map[string]string{"pullRequest": "42", "focus": "reviews"})
		result, err := definition.Execute(context.Background(), "call-1", raw, nil)
		if err != nil {
			t.Fatalf("pr_feedback: %v", err)
		}
		text := result.Content[0].(ai.TextContent).Text
		if text != "Review feedback on pull request acme/app#42" {
			t.Fatalf("result = %q", text)
		}
	}
	if !found {
		t.Fatal("pr_feedback is not registered")
	}
	want := rpc.WorkspaceReadPullRequestFeedbackParams{WorkspaceID: "ws-1", Reference: "42", Focus: "reviews"}
	if len(backend.feedback) != 1 || backend.feedback[0] != want {
		t.Fatalf("feedback reads = %+v, want %+v", backend.feedback, want)
	}
}
