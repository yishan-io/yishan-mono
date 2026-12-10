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

// followUpSpy records whether a task run reached the create follow-up, and
// answers with result (a started ys chat when unset).
type followUpSpy struct {
	called bool
	result workspace.TaskRunResult
}

func (s *followUpSpy) AfterCreate(workspace.CreatePlan, workspace.Workspace) workspace.TaskRunResult {
	s.called = true
	if s.result.Status != "" {
		return s.result
	}
	return workspace.TaskRunResult{Status: "started", SessionID: "ys-session", Agent: "ys"}
}

func opensInTerminal(context.Context) bool { return true }

// terminalTaskRunService runs task runs with real terminals whose shell is
// cat, so nothing runs the typed line.
func terminalTaskRunService(t *testing.T, deps Deps) (*Service, *terminal.Manager) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX pty")
	}
	t.Setenv("SHELL", "/bin/cat")
	terminals := terminal.NewManager()
	deps.Terminals = terminals
	t.Cleanup(func() { terminals.StopAllForWorkspace(context.Background(), "ws-1") })
	return New(deps), terminals
}

// assertClaudeTerminal checks the one terminal a Claude task run opened.
func assertClaudeTerminal(t *testing.T, terminals *terminal.Manager, result workspace.TaskRunResult) {
	t.Helper()
	if result != (workspace.TaskRunResult{Status: "started"}) {
		t.Fatalf("result = %+v, want started without a chat session", result)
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

func TestRunTaskRun_ClaudeOpensAChatByDefault(t *testing.T) {
	chat := workspace.TaskRunResult{Status: "started", SessionID: "claude-1", Title: "Task: x", Agent: "claude"}
	followUp := &followUpSpy{result: chat}
	svc, terminals := terminalTaskRunService(t, Deps{CreateFollowUp: followUp})

	result := svc.runTaskRun(claudeTaskRunPlan("x", ""), workspace.Workspace{ID: "ws-1", Path: t.TempDir()})

	if result != chat || !followUp.called {
		t.Fatalf("result = %+v, follow-up called = %v", result, followUp.called)
	}
	if sessions := terminals.ListSessions(terminal.ListSessionsRequest{}); len(sessions) != 0 {
		t.Fatalf("a chat run opened terminals: %+v", sessions)
	}
}

func TestRunTaskRun_ClaudeOpensATerminalWhenTheUserChoseIt(t *testing.T) {
	followUp := &followUpSpy{}
	svc, terminals := terminalTaskRunService(t, Deps{CreateFollowUp: followUp, ClaudeOpensInTerminal: opensInTerminal})

	result := svc.runTaskRun(claudeTaskRunPlan("fix the build", ""), workspace.Workspace{ID: "ws-1", Path: t.TempDir()})

	if followUp.called {
		t.Fatal("a terminal Claude task run reached the agent service")
	}
	assertClaudeTerminal(t, terminals, result)
}

func TestRunTaskRun_ClaudeFallsBackToATerminalWhenTheChatFails(t *testing.T) {
	followUp := &followUpSpy{result: workspace.TaskRunResult{Status: "failed"}}
	svc, terminals := terminalTaskRunService(t, Deps{CreateFollowUp: followUp})

	result := svc.runTaskRun(claudeTaskRunPlan("fix the build", ""), workspace.Workspace{ID: "ws-1", Path: t.TempDir()})

	if !followUp.called {
		t.Fatal("the chat was not tried first")
	}
	assertClaudeTerminal(t, terminals, result)
}

func TestRunTaskRun_ClaudeFailsWithoutTerminals(t *testing.T) {
	followUp := &followUpSpy{}
	svc := New(Deps{CreateFollowUp: followUp, ClaudeOpensInTerminal: opensInTerminal})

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
