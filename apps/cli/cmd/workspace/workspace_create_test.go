package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/daemonrpc"

	"github.com/spf13/cobra"
)

func TestBuildWorkspaceCreateRPCRequest(t *testing.T) {
	cmd := newWorkspaceCreateTestCommand()
	cmd.Flags().Set("project-id", "proj-1")
	cmd.Flags().Set("branch", "feature/test")
	cmd.Flags().Set("source-branch", "main")
	cmd.Flags().Set("name", "feature-test")
	cmd.Flags().Set("task-run-prompt", "fix bug")
	cmd.Flags().Set("task-run-model", "sonnet")
	cmd.Flags().Set("task-run-agent", "claude")

	request, err := buildWorkspaceCreateRPCRequest(cmd)
	if err != nil {
		t.Fatalf("buildWorkspaceCreateRPCRequest: %v", err)
	}

	if request.ProjectID != "proj-1" {
		t.Fatalf("ProjectID = %q, want %q", request.ProjectID, "proj-1")
	}
	if request.Branch != "feature/test" {
		t.Fatalf("Branch = %q, want %q", request.Branch, "feature/test")
	}
	if request.SourceBranch != "main" {
		t.Fatalf("SourceBranch = %q, want %q", request.SourceBranch, "main")
	}
	if request.WorkspaceName != "feature-test" {
		t.Fatalf("WorkspaceName = %q, want %q", request.WorkspaceName, "feature-test")
	}
	if request.TaskRun == nil {
		t.Fatal("TaskRun = nil, want config")
	}
	want := workspace.TaskRunConfig{AgentKind: "claude", Prompt: "fix bug", Model: "sonnet"}
	if *request.TaskRun != want {
		t.Fatalf("TaskRun = %#v, want %#v", request.TaskRun, want)
	}
}

func newWorkspaceCreateTestCommand() *cobra.Command {
	cmd := &cobra.Command{Use: "create"}
	cmd.Flags().String("project-id", "", "")
	cmd.Flags().String("branch", "", "")
	cmd.Flags().String("source-branch", "", "")
	cmd.Flags().String("name", "", "")
	cmd.Flags().String("task-run-prompt", "", "")
	cmd.Flags().String("task-run-model", "", "")
	cmd.Flags().String("task-run-agent", "", "")
	return cmd
}

func mustMarshalFrontendEvent(t *testing.T, topic string, payload any) json.RawMessage {
	t.Helper()

	encodedPayload, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	encodedEvent, err := json.Marshal(map[string]any{"topic": topic, "payload": json.RawMessage(encodedPayload)})
	if err != nil {
		t.Fatalf("marshal event: %v", err)
	}
	return encodedEvent
}

func TestBuildTaskRunConfig(t *testing.T) {
	t.Run("returns nil when prompt is empty", func(t *testing.T) {
		if got := buildTaskRunConfig("", "", "claude"); got != nil {
			t.Fatalf("buildTaskRunConfig without prompt = %+v, want nil", got)
		}
	})

	t.Run("returns config with prompt and model", func(t *testing.T) {
		got := buildTaskRunConfig("investigate bug", "gpt-5", "")
		if got == nil {
			t.Fatal("buildTaskRunConfig returned nil, want non-nil")
		}
		if got.AgentKind != "" {
			t.Fatalf("AgentKind = %q, want empty so the daemon defaults to the Yishan agent", got.AgentKind)
		}
		if got.Prompt != "investigate bug" || got.Model != "gpt-5" {
			t.Fatalf("TaskRun = %#v, want investigate bug/gpt-5", got)
		}
	})

	t.Run("passes the agent kind", func(t *testing.T) {
		got := buildTaskRunConfig("investigate bug", "", "claude")
		if got == nil || got.AgentKind != "claude" {
			t.Fatalf("TaskRun = %#v, want agent kind claude", got)
		}
	})
}

func TestWorkspaceCreateCompletion_Output(t *testing.T) {
	for _, status := range []string{"started", "failed", ""} {
		t.Run("run_"+status, func(t *testing.T) {
			var out bytes.Buffer
			var completed daemonrpc.CompletedEvent
			payload := `{"workspaceId":"ws-1","worktreePath":"/tmp/ws-1","taskRunStatus":"` + status + `","taskRunSessionId":"session-1","taskRunTitle":"Task title"}`
			if err := json.Unmarshal([]byte(payload), &completed); err != nil {
				t.Fatal(err)
			}
			renderWorkspaceCreateCompletion(&out, "ws-1", &completed)
			if !strings.Contains(out.String(), "Created: ws-1  /tmp/ws-1\n") {
				t.Fatalf("output: %s", &out)
			}
			if status == "" {
				if strings.Contains(out.String(), "Task run") {
					t.Fatalf("unexpected run: %s", &out)
				}
			} else {
				for _, line := range []string{"Task " +
					"run: " + status + "\n", "Task run session: session-1\n", "Task run title: Task title\n"} {
					if !strings.Contains(out.String(), line) {
						t.Errorf("missing %q in %s", line, &out)
					}
				}
			}
		})
	}
}

type workspaceCreateFlowClient struct {
	notification func(string, json.RawMessage)
	payload      json.RawMessage
}

func (c *workspaceCreateFlowClient) Call(method string, params any, out any) error {
	return c.CallContext(context.Background(), method, params, out)
}

func (c *workspaceCreateFlowClient) CallContext(_ context.Context, method string, _ any, out any) error {
	if method == "workspace.create" {
		encoded := []byte(`{"id":"ws-flow","status":"creating"}`)
		if err := json.Unmarshal(encoded, out); err != nil {
			return err
		}
		c.notification("events.frontendStream", c.payload)
	}
	return nil
}
func (c *workspaceCreateFlowClient) SetNotificationHandler(handler func(string, json.RawMessage)) {
	c.notification = handler
}
func (c *workspaceCreateFlowClient) Close() error { return nil }

func TestWorkspaceCreateCompletion_CommandKeepsCreatedOnRunFailure(t *testing.T) {
	for _, status := range []string{"started", "failed", ""} {
		t.Run("run_"+status, func(t *testing.T) {
			var out bytes.Buffer
			cmd := newWorkspaceCreateTestCommand()
			cmd.SetContext(context.Background())
			cmd.SetOut(&out)
			client := &workspaceCreateFlowClient{
				payload: mustMarshalFrontendEvent(t, "workspace.create.completed", map[string]string{
					"workspaceId": "ws-flow", "taskRunStatus": status,
				}),
			}
			if err := createWorkspaceWithDaemonClient(cmd, client, daemonrpc.CreateRequest{}); err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(out.String(), "Created: ws-flow\n") {
				t.Fatalf("lost ID: %s", &out)
			}
			if status != "" && !strings.Contains(out.String(), "Task run: "+status+"\n") {
				t.Fatalf("lost status: %s", &out)
			}
			if status == "" && strings.Contains(out.String(), "Task run:") {
				t.Fatalf("unexpected run: %s", &out)
			}
		})
	}
}
