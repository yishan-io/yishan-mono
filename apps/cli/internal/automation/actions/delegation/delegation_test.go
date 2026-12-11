package delegation

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/eventhub"
)

func TestBranchName_SlugsTheRuleAndEndsWithTheRun(t *testing.T) {
	got := branchName("Fix  CI: on Failure!", "01a2649e-565b-74da-91f3-3542f6b9f9de")
	if got != "auto/fix-ci-on-failure-f6b9f9de" {
		t.Fatalf("branchName = %q", got)
	}
	if got := branchName("修复", "abc"); got != "auto/automation-abc" {
		t.Fatalf("branchName of a name without ASCII = %q", got)
	}
}

func TestRun_CreatesTheWorkspaceForTheEventsTask(t *testing.T) {
	var asked Request
	action := New(Deps{Create: func(_ context.Context, req Request) (Created, error) {
		asked = req
		return Created{WorkspaceID: "ws-9", SessionID: "s-9", TaskRunStatus: "started"}, nil
	}})
	rule := eventhub.Rule{ID: "r", Name: "Pick up", ProjectID: "p1",
		ActionConfig: json.RawMessage(`{"agentKind":"claude","prompt":"Do {{event.title}}"}`)}
	run := eventhub.Run{ID: "run-12345678", Payload: json.RawMessage(`{"title":"login"}`)}
	result := action.Run(context.Background(), rule, run)
	want := Request{ProjectID: "p1", Name: "pick-up-12345678", Branch: "auto/pick-up-12345678",
		SourceBranch: "main", AgentKind: "claude", Prompt: `Do "login"`}
	if asked != want {
		t.Fatalf("request = %#v, want %#v", asked, want)
	}
	if result.Status != eventhub.RunSucceeded || result.WorkspaceID != "ws-9" || result.SessionID != "s-9" {
		t.Fatalf("result = %#v", result)
	}
}

func TestRun_FailsWhenTheAgentDidNotStart(t *testing.T) {
	for name, create := range map[string]func(context.Context, Request) (Created, error){
		"create failed": func(context.Context, Request) (Created, error) { return Created{}, errors.New("no repo") },
		"agent failed": func(context.Context, Request) (Created, error) {
			return Created{WorkspaceID: "ws", TaskRunStatus: "failed"}, nil
		},
	} {
		result := New(Deps{Create: create}).Run(context.Background(),
			eventhub.Rule{ActionConfig: json.RawMessage(`{"prompt":"x"}`)}, eventhub.Run{ID: "r"})
		if result.Status != eventhub.RunFailed || result.ErrorMessage == "" {
			t.Errorf("%s: result = %#v", name, result)
		}
	}
}
