package service

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// TestHandleWorkspaceCreate_RejectsInvalidTaskRunBeforePublishingStart verifies
// that input validation runs before any event is published (the handler calls
// Service.Create, which prepares before emitting created events).
func TestWorkspaceCreate_RejectsInvalidTaskRunBeforePublishingStart(t *testing.T) {
	handler := newWorkspaceCreateFlowTestHandler(t, "http://unused")
	subscriptionID, events := handler.deps.Events.Subscribe()
	defer handler.deps.Events.Unsubscribe(subscriptionID)

	params, err := json.Marshal(workspace.CreateCommand{
		OrganizationID: "org-1",
		ProjectID:      "proj-1",
		SourcePath:     "/tmp/primary-repo",
		RepoKey:        "acme/repo",
		TargetBranch:   "feature/test",
		SourceBranch:   "main",
		TaskRun:        &workspace.TaskRunConfig{AgentKind: "builder"},
	})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}

	_, err = handler.callRPCForTest(context.Background(), rpc.MethodWorkspaceCreate, params)
	if err == nil || !strings.Contains(err.Error(), "unsupported task-run agent kind") {
		t.Fatalf("err = %v, want unsupported task-run agent kind", err)
	}
	expectNoEvent(t, events, 100*time.Millisecond)
}

func TestCreateCompleted_TaskRunFields(t *testing.T) {
	cases := []struct {
		name     string
		followUp CreateFollowUp
		fields   map[string]any
	}{
		{name: "no follow-up"},
		{name: "no task run", followUp: completedTaskRun{}},
		{
			name:     "failed",
			followUp: completedTaskRun{Status: "failed"},
			fields:   map[string]any{"taskRunStatus": "failed"},
		},
		{
			name:     "started",
			followUp: completedTaskRun{Status: "started", SessionID: "task-ws", Title: "Task: investigate"},
			fields: map[string]any{
				"taskRunStatus": "started", "taskRunSessionId": "task-ws", "taskRunTitle": "Task: investigate",
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hub := eventbus.NewHub()
			id, events := hub.Subscribe()
			defer hub.Unsubscribe(id)
			svc := NewService(Deps{Events: hub, CreateFollowUp: tc.followUp})
			plan := workspace.CreatePlan{LocalCreate: &workspace.CreateRequest{}}
			svc.publishCreateCompleted(plan, workspace.Workspace{ID: "ws", Path: "/worktree"})
			got := collectUntil(t, events, eventbus.TopicWorkspaceCreateCompleted, time.Second)[0]
			want := map[string]any{"workspaceId": "ws", "worktreePath": "/worktree", "lifecycleScriptWarnings": []any{}}
			for key, value := range tc.fields {
				want[key] = value
			}
			if !reflect.DeepEqual(got.Payload, want) {
				t.Fatalf("completion payload = %#v, want %#v", got.Payload, want)
			}
		})
	}
}

type completedTaskRun workspace.TaskRunResult

func (result completedTaskRun) AfterCreate(workspace.CreatePlan, workspace.Workspace) workspace.TaskRunResult {
	return workspace.TaskRunResult(result)
}

func newWorkspaceCreateFlowTestHandler(t *testing.T, baseURL string) *Service {
	t.Helper()
	runtime := account.New(&config.Config{API: config.APIConfig{BaseURL: baseURL, Token: "test-token"}})
	handler := newTestService(t, runtime, "node-local")
	return handler
}
