package delegation

import (
	"errors"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

func TestRunner_ContinuedRunWorksInTheSameChildWithItsContext(t *testing.T) {
	f := newAgentFixture(t)
	parent := f.parent(t, f.fauxModel(t, reply("it is in a.toml"), reply("timeout is 30s")))
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)
	first, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	waitResult(t, first)

	req := request(parent, "")
	req.Continue, req.Prompt = first.RunID(), "and the timeout?"
	second, err := runner.Start(req)
	mustNoErr(t, err)
	result := waitResult(t, second)

	if result.Status != StatusCompleted || result.Text != "timeout is 30s" {
		t.Fatalf("result = %+v", result)
	}
	if second.ChildSessionID() != first.ChildSessionID() || second.RunID() == first.RunID() {
		t.Fatalf("runs %s/%s, children %s/%s", first.RunID(), second.RunID(),
			first.ChildSessionID(), second.ChildSessionID())
	}
	runs, err := Runs(t.Context(), parent, runner.Running)
	mustNoErr(t, err)
	if len(runs) != 2 || runs[1].Role != "explore" || runs[1].Status != StatusCompleted {
		t.Fatalf("runs = %+v", runs)
	}
	if prompts := userPrompts(t, f, parent, first.ChildSessionID()); len(prompts) != 2 {
		t.Fatalf("child prompts = %q, want both tasks in one session", prompts)
	}
}

func TestRunner_ContinuationRefusals(t *testing.T) {
	f := newAgentFixture(t)
	started := make(chan struct{}, 1)
	parent := f.parent(t, f.slowModel(t, started))
	roles := roleSet{"explore": testRole("explore", role.AccessRead), "plan": testRole("plan", role.AccessRead)}
	runner, _ := f.runner(t, roles, nil)
	busy, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	<-started

	cases := []struct {
		name, role, continues string
		want                  error
	}{
		{"a run still at work", "", busy.RunID(), ErrChildBusy},
		{"another role", "plan", busy.RunID(), ErrRoleMismatch},
		{"an unknown run", "", "no-such-run", ErrRunNotFound},
	}
	for _, tc := range cases {
		req := request(parent, tc.role)
		req.Continue = tc.continues
		if _, err := runner.Start(req); !errors.Is(err, tc.want) {
			t.Errorf("%s: Start = %v, want %v", tc.name, err, tc.want)
		}
	}
}

// userPrompts reads the user messages of a closed child session.
func userPrompts(t *testing.T, f *agentFixture, parent *session.Session, childID string) []string {
	t.Helper()
	cwd := parent.State().CWD
	child, err := f.agent.Open(t.Context(), session.OpenOptions{
		SessionID: childID, CWD: cwd, Child: &session.Child{ParentID: parent.ID(), ParentCWD: cwd, Role: "explore"},
	})
	mustNoErr(t, err)
	defer child.Stop()
	page, err := child.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	var prompts []string
	for _, message := range page.Messages {
		if message.Role == conversation.RoleUser {
			prompts = append(prompts, conversation.TextOf(&message))
		}
	}
	return prompts
}
