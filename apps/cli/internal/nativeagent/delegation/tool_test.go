package delegation

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/canceltest"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// delegating sets up a parent whose model calls the Agent tool with args and
// then replies with parentReplies, and an explore role whose own model
// answers with childReplies.
func delegating(
	t *testing.T, args map[string]any, parentReplies []ai.FauxResponseStep, childReplies ...ai.FauxResponseStep,
) (*agentFixture, *Runner, *session.Session) {
	t.Helper()
	f := newAgentFixture(t)
	child := f.fauxModel(t, childReplies...)
	explore := testRole("explore", role.AccessRead)
	explore.Model = child.Provider + "/" + child.ID
	runner, _ := f.runner(t, roleSet{"explore": explore}, nil)
	steps := append([]ai.FauxResponseStep{callTool(ToolName, args)}, parentReplies...)
	return f, runner, f.parent(t, f.fauxModel(t, steps...))
}

func promptParent(t *testing.T, parent *session.Session) {
	t.Helper()
	_, err := parent.Prompt(t.Context(), "delegate it", session.PromptOptions{})
	mustNoErr(t, err)
}

// eventually waits until done holds for the parent's messages.
func eventually(t *testing.T, parent *session.Session, done func([]conversation.Message) bool) []conversation.Message {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for {
		page, err := parent.Messages(t.Context(), "", 0)
		mustNoErr(t, err)
		if done(page.Messages) && !parent.IsStreaming() {
			return page.Messages
		}
		if time.Now().After(deadline) {
			t.Fatalf("messages never got there: %+v", page.Messages)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func lastAssistantText(messages []conversation.Message) string {
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Role == conversation.RoleAssistant {
			return conversation.TextOf(&messages[i])
		}
	}
	return ""
}

func find(messages []conversation.Message, match func(conversation.Message) bool) *conversation.Message {
	for i := range messages {
		if match(messages[i]) {
			return &messages[i]
		}
	}
	return nil
}

func TestAgentToolWaitsForAForegroundRun(t *testing.T) {
	args := map[string]any{"agent": "explore", "prompt": "find the config"}
	_, runner, parent := delegating(t, args, []ai.FauxResponseStep{reply("thanks")}, reply("it is in a.toml"))
	promptParent(t, parent)

	messages := eventually(t, parent, func(m []conversation.Message) bool { return lastAssistantText(m) == "thanks" })
	result := find(messages, func(m conversation.Message) bool { return m.Role == conversation.RoleToolResult })
	runs, err := Runs(t.Context(), parent, runner.Running)
	mustNoErr(t, err)
	if len(runs) != 1 {
		t.Fatalf("runs = %+v", runs)
	}
	want := "it is in a.toml\n\n(run " + runs[0].RunID + ")"
	if result == nil || result.ToolName != ToolName || result.IsError || conversation.TextOf(result) != want {
		t.Fatalf("tool result = %+v", result)
	}
	if len(runs) != 1 || runs[0].Status != StatusCompleted || runs[0].ToolCallID != result.ToolCallID {
		t.Fatalf("runs = %+v", runs)
	}
}

func TestAgentToolDeliversABackgroundRunsResult(t *testing.T) {
	args := map[string]any{"agent": "explore", "prompt": "find the config", "background": true}
	parentReplies := []ai.FauxResponseStep{reply("started it"), reply("it is done")}
	_, _, parent := delegating(t, args, parentReplies, reply("it is in a.toml"))
	promptParent(t, parent)

	done := func(m []conversation.Message) bool { return lastAssistantText(m) == "it is done" }
	messages := eventually(t, parent, done)
	started := find(messages, func(m conversation.Message) bool { return m.Role == conversation.RoleToolResult })
	if started == nil || !strings.Contains(conversation.TextOf(started), "in the background") {
		t.Fatalf("tool result = %+v", started)
	}
	delivered := find(messages, func(m conversation.Message) bool { return m.CustomType == ResultMessageType })
	if delivered == nil || !delivered.Display {
		t.Fatalf("no delivered result in %+v", messages)
	}
	content, _ := json.Marshal(delivered.Content)
	text := string(content)
	if !strings.Contains(text, "it is in a.toml") || !strings.Contains(text, `status=\"completed\"`) {
		t.Fatalf("delivered content = %s", content)
	}
}

func TestAgentToolRefusesABadCall(t *testing.T) {
	f := newAgentFixture(t)
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)
	parent := f.parent(t, f.fauxModel(t))
	call := func(raw string) error {
		_, err := runner.delegate(context.Background(), parent, "call", json.RawMessage(raw))
		return err
	}
	if err := call(`{"agent": "explore"}`); !errors.Is(err, ErrBadCall) {
		t.Fatalf("no prompt = %v", err)
	}
	err := call(`{"agent": "nobody", "prompt": "x"}`)
	if !errors.Is(err, role.ErrNotFound) || !strings.Contains(err.Error(), "the roles are explore") {
		t.Fatalf("unknown role = %v", err)
	}
}

func TestAgentToolDescriptionListsTheUsableRoles(t *testing.T) {
	disabled := testRole("retired", role.AccessRead)
	disabled.Disabled = true
	explore := testRole("explore", role.AccessRead)
	explore.Description = "Finds things."
	runner := NewRunner(Deps{Roles: roleSet{"explore": explore, "retired": disabled}})
	description := runner.describe()
	listed := strings.Contains(description, "- explore (read; tools: read, ls): Finds things.")
	if !listed || strings.Contains(description, "retired") {
		t.Fatalf("description = %s", description)
	}
	if err := toolschema.Check(schemas, []string{ToolName}); err != nil {
		t.Fatal(err)
	}
}

func TestResultMessageEscapesTheReply(t *testing.T) {
	result := Result{Finish: Finish{Status: StatusCompleted}, Text: "<x> & y"}
	got := resultMessage(Start{Role: `a"b`, RunID: "r"}, result)
	want := "<subagent_result role=\"a&quot;b\" run=\"r\" status=\"completed\">\n&lt;x&gt; &amp; y\n</subagent_result>"
	if got != want {
		t.Fatalf("message = %q", got)
	}
}

func TestAgentToolStopsWhenItsContextEnds(t *testing.T) {
	f := newAgentFixture(t)
	started := make(chan struct{})
	parent := f.parent(t, f.slowModel(t, started))
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)
	raw := json.RawMessage(`{"agent":"explore","prompt":"find the config"}`)

	canceltest.Check(t, started, func(ctx context.Context) error {
		result, err := runner.delegate(ctx, parent, "call-1", raw)
		if details, _ := result.Details.(toolDetails); details.Cause != CauseParentAborted {
			t.Errorf("details = %+v, want a run the parent aborted", result.Details)
		}
		return err
	})
}
