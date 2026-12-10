package service

import (
	"context"
	"runtime"
	"testing"

	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
)

func claudeTaskRunPlan(prompt, model string) workspace.CreatePlan {
	return workspace.CreatePlan{LocalCreate: &workspace.CreateRequest{
		TaskRun: &workspace.TaskRunConfig{AgentKind: "claude", Prompt: prompt, Model: model},
	}}
}

// followUpSpy records whether a task run reached the create follow-up.
type followUpSpy struct{ called bool }

func (s *followUpSpy) AfterCreate(workspace.CreatePlan, workspace.Workspace) workspace.TaskRunResult {
	s.called = true
	return workspace.TaskRunResult{Status: "started", SessionID: "ys-session"}
}

func TestRunTaskRun_ClaudeOpensATerminalInTheWorkspace(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX pty")
	}
	// The terminal starts $SHELL; cat stands in for it, so nothing runs the typed line.
	t.Setenv("SHELL", "/bin/cat")
	terminals := terminal.NewManager()
	followUp := &followUpSpy{}
	svc := New(Deps{Terminals: terminals, CreateFollowUp: followUp})
	created := workspace.Workspace{ID: "ws-1", Path: t.TempDir()}
	t.Cleanup(func() { terminals.StopAllForWorkspace(context.Background(), created.ID) })

	result := svc.runTaskRun(claudeTaskRunPlan("fix the build", ""), created)

	if result != (workspace.TaskRunResult{Status: "started"}) {
		t.Fatalf("result = %+v, want started without a chat session", result)
	}
	if followUp.called {
		t.Fatal("a Claude task run reached the Yishan agent")
	}
	sessions := terminals.ListSessions(terminal.ListSessionsRequest{})
	if len(sessions) != 1 {
		t.Fatalf("sessions = %+v, want one", sessions)
	}
	got := sessions[0]
	if got.WorkspaceID != "ws-1" || got.TabID != "task-ws-1" || got.PaneID != "pane-task-ws-1" ||
		got.Title != "Task: fix the build" || got.AgentKind != "claude" {
		t.Fatalf("session = %+v", got)
	}
}

func TestRunTaskRun_ClaudeFailsWithoutTerminals(t *testing.T) {
	followUp := &followUpSpy{}
	svc := New(Deps{CreateFollowUp: followUp})

	result := svc.runTaskRun(claudeTaskRunPlan("x", ""), workspace.Workspace{ID: "ws"})

	if result.Status != "failed" || followUp.called {
		t.Fatalf("result = %+v, follow-up called = %v", result, followUp.called)
	}
}

func TestRunTaskRun_OtherKindsGoToTheFollowUp(t *testing.T) {
	followUp := &followUpSpy{}
	svc := New(Deps{CreateFollowUp: followUp})
	plan := workspace.CreatePlan{LocalCreate: &workspace.CreateRequest{
		TaskRun: &workspace.TaskRunConfig{AgentKind: "ys", Prompt: "x"},
	}}

	result := svc.runTaskRun(plan, workspace.Workspace{ID: "ws"})

	if !followUp.called || result.SessionID != "ys-session" {
		t.Fatalf("result = %+v, follow-up called = %v", result, followUp.called)
	}
}

func TestClaudeCommandLine(t *testing.T) {
	cases := []struct {
		name, goos, model, want string
	}{
		{name: "prompt from the environment", goos: "darwin", want: `claude "$YISHAN_TASK_PROMPT"`},
		{name: "model", goos: "linux", model: "opus", want: `claude "$YISHAN_TASK_PROMPT" --model opus`},
		{name: "quoted model", goos: "linux", model: "a b", want: `claude "$YISHAN_TASK_PROMPT" --model 'a b'`},
		{name: "windows", goos: "windows", want: `claude "%YISHAN_TASK_PROMPT%"`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := claudeCommandLine(tc.goos, tc.model); got != tc.want {
				t.Fatalf("line = %q, want %q", got, tc.want)
			}
		})
	}
}
