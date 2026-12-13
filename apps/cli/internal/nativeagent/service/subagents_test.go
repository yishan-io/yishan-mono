package service

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
)

// startParent starts a session on a scripted model whose replies are steps.
// Its subagents run the same model, so their replies come from steps too, in
// the order the calls reach it.
func (f *fixture) startParent(t *testing.T, id string, steps ...ai.FauxResponseStep) *recordingSink {
	t.Helper()
	return f.startParentOn(t, id, ai.FauxConfig{}, steps...)
}

// startSlowParent starts a session whose first reply streams for minutes,
// until a stop aborts it; started is closed when that reply is asked for.
func (f *fixture) startSlowParent(t *testing.T, id string) (started <-chan struct{}) {
	t.Helper()
	asked := make(chan struct{})
	f.startParentOn(t, id, ai.FauxConfig{TokensPerSecond: 5}, slowStep(asked))
	return asked
}

func (f *fixture) startParentOn(
	t *testing.T, id string, cfg ai.FauxConfig, steps ...ai.FauxResponseStep,
) *recordingSink {
	t.Helper()
	cfg.ProviderID, cfg.Model = "faux-"+id, "m"
	faux := ai.NewFauxProvider(cfg)
	faux.SetResponses(steps)
	if err := f.service.deps.Agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()); err != nil {
		t.Fatal(err)
	}
	params := AgentSessionStartParams{
		Protocol: AgentSessionProtocol, SessionID: id, TabID: "tab-" + id, WorkspaceID: "w1", CWD: f.cwd,
		Model: &ModelRef{Provider: "faux-" + id, ID: "m"},
	}
	if _, err := f.service.Start(t.Context(), nil, params); err != nil {
		t.Fatal(err)
	}
	sink := &recordingSink{}
	open, err := f.service.lookup(id)
	if err != nil {
		t.Fatal(err)
	}
	open.events.bind(sink, 0)
	return sink
}

func replyStep(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

func toolStep(name string, args map[string]any) ai.FauxResponseStep {
	return ai.FauxStaticStep(
		ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxToolCall(name, args, nil)}, StopReason: "toolUse"},
	)
}

// slowStep is a long reply, which a slow model streams until it is aborted;
// asked is closed when the reply is asked for. (A faux model's factory gets
// no cancellation signal, so it cannot wait for one.)
func slowStep(asked chan<- struct{}) ai.FauxResponseStep {
	return ai.FauxFactoryStep(func(
		ai.TranscriptContext, ai.StreamOptions, *ai.FauxProviderState, *ai.Model,
	) (ai.AssistantMessage, error) {
		close(asked)
		return ai.AssistantMessage{
			Content:    []ai.AssistantContentBlock{ai.TextContent{Text: strings.Repeat("word ", 2000)}},
			StopReason: ai.StopReasonStop,
		}, nil
	})
}

// waitUntil polls cond for up to ten seconds.
func waitUntil(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("timed out waiting for " + what)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func (f *fixture) active(t *testing.T) []AgentSessionActive {
	t.Helper()
	listed, err := f.service.ListActive(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return listed.Sessions
}

func (f *fixture) runs(t *testing.T, parentID string) []SubagentRun {
	t.Helper()
	page, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: parentID})
	if err != nil {
		t.Fatal(err)
	}
	return page.Subagents
}

func (f *fixture) childOf(t *testing.T, parentID string) *AgentSessionActive {
	t.Helper()
	for _, active := range f.active(t) {
		if active.ParentSessionID == parentID {
			return &active
		}
	}
	return nil
}

func TestAgentToolRunsASubagentAndReportsIt(t *testing.T) {
	f := newFixture(t)
	call := toolStep("Agent", map[string]any{"agent": "explore", "prompt": "find the config"})
	sink := f.startParent(t, "p", call, replyStep("it is in a.toml"), replyStep("thanks"))
	if _, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "p", Text: "go"}); err != nil {
		t.Fatal(err)
	}

	waitUntil(t, "the run's end", func() bool {
		runs := f.runs(t, "p")
		return len(runs) == 1 && runs[0].Status == "completed"
	})
	run := f.runs(t, "p")[0]
	if run.Role != "explore" || run.ToolCallID == "" || run.Summary != "it is in a.toml" || run.Usage == nil {
		t.Fatalf("run = %+v", run)
	}
	waitUntil(t, "the run's events", func() bool {
		_, types := sink.delivered()
		return slices.Contains(types, "subagent_started") && slices.Contains(types, "subagent_finished")
	})
	waitUntil(t, "the child to close", func() bool { return f.childOf(t, "p") == nil })
}

func TestASubagentIsListedUntilItsRunIsStopped(t *testing.T) {
	f := newFixture(t)
	asked := f.startSlowParent(t, "p")
	started, err := f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{
		SessionID: "p", Role: "explore", Prompt: "look around",
	})
	if err != nil {
		t.Fatal(err)
	}
	<-asked
	waitUntil(t, "the child", func() bool {
		child := f.childOf(t, "p")
		return child != nil && child.RunID == started.RunID
	})
	child := f.childOf(t, "p")
	if child.SessionID != started.ChildSessionID || child.Role != "explore" || child.WorkspaceID != "w1" {
		t.Fatalf("child = %+v", child)
	}
	state, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: child.SessionID})
	if err != nil || state.ParentSessionID != "p" || state.RunID != started.RunID || state.Role != "explore" {
		t.Fatalf("child state = %+v, %v", state, err)
	}

	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: child.SessionID}); err != nil {
		t.Fatal(err)
	}
	if f.childOf(t, "p") != nil {
		t.Fatal("the stopped child is still listed")
	}
	if runs := f.runs(t, "p"); len(runs) != 1 || runs[0].Status != "cancelled" {
		t.Fatalf("runs = %+v", runs)
	}
	_, err = f.service.StopSubagent(t.Context(), AgentSessionStopSubagentParams{RunID: started.RunID})
	if reasonOf(t, err) != ReasonSubagentNotFound {
		t.Fatalf("stopping it again = %v", err)
	}
}

func TestStoppingTheParentStopsItsSubagents(t *testing.T) {
	f := newFixture(t)
	asked := f.startSlowParent(t, "p")
	if _, err := f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{
		SessionID: "p", Role: "explore", Prompt: "look around",
	}); err != nil {
		t.Fatal(err)
	}
	<-asked
	waitUntil(t, "the child", func() bool { return f.childOf(t, "p") != nil })
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "p"}); err != nil {
		t.Fatal(err)
	}
	if active := f.active(t); len(active) != 0 {
		t.Fatalf("still open: %+v", active)
	}
}

func TestASubagentsQuestionIsAnsweredInItsParent(t *testing.T) {
	f := newFixture(t)
	ask := toolStep("ask_user", map[string]any{"question": "Which file?"})
	f.startParent(t, "p", ask, replyStep("read a.toml"), replyStep("noted"))
	started, err := f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{
		SessionID: "p", Role: "explore", Prompt: "look around",
	})
	if err != nil {
		t.Fatal(err)
	}
	var pending *UIRequest
	waitUntil(t, "the question", func() bool {
		state, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: "p"})
		pending = state.PendingUIRequest
		return err == nil && pending != nil
	})
	if pending.Origin == nil || pending.Origin.RunID != started.RunID || pending.Origin.Role != "explore" {
		t.Fatalf("question = %+v", pending)
	}
	if _, err := f.service.RespondUI(t.Context(), AgentSessionRespondUIParams{
		SessionID: "p", RequestID: pending.RequestID, Answer: UIAnswer{Text: "a.toml"},
	}); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the run's end", func() bool {
		runs := f.runs(t, "p")
		return len(runs) == 1 && runs[0].Status == "completed" && runs[0].Summary == "read a.toml"
	})
}

func TestSubagentCommandsRefuseWhatTheyCannotDo(t *testing.T) {
	f := newFixture(t)
	f.startParent(t, "p")
	_, err := f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{
		SessionID: "p", Role: "nobody", Prompt: "x",
	})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("unknown role = %v", err)
	}
	_, err = f.service.StartSubagent(t.Context(), AgentSessionStartSubagentParams{SessionID: "p", Role: "explore"})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("no prompt = %v", err)
	}
	roles, err := f.service.ListRoles(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	names := make([]string, 0, len(roles.Roles))
	for _, found := range roles.Roles {
		names = append(names, found.Name)
	}
	if !slices.Contains(names, "explore") || !slices.Contains(names, "builder") {
		t.Fatalf("roles = %v", names)
	}
}

func TestAFinishedSubagentOpensForReadingUntilItsParentStops(t *testing.T) {
	f := newFixture(t)
	call := toolStep("Agent", map[string]any{"agent": "explore", "prompt": "find the config"})
	f.startParent(t, "p", call, replyStep("it is in a.toml"), replyStep("thanks"))
	if _, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "p", Text: "go"}); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the run's end", func() bool {
		runs := f.runs(t, "p")
		return len(runs) == 1 && runs[0].Status == "completed" && f.childOf(t, "p") == nil
	})
	run := f.runs(t, "p")[0]

	opened, err := f.service.OpenSubagent(t.Context(), nil, AgentSessionOpenSubagentParams{
		Protocol: AgentSessionProtocol, SessionID: "p", ChildSessionID: run.ChildSessionID,
	})
	if err != nil {
		t.Fatal(err)
	}
	checkNoSideQuestions(t, f, opened.Snapshot)
	if opened.Snapshot.ParentSessionID != "p" || opened.Snapshot.RunID != run.RunID || opened.Snapshot.IsStreaming {
		t.Fatalf("snapshot = %+v", opened.Snapshot)
	}
	page, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: run.ChildSessionID})
	if err != nil || len(page.Messages) < 2 || page.Subagents != nil {
		t.Fatalf("child messages = %+v, %v", page, err)
	}
	_, err = f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: run.ChildSessionID, Text: "more"})
	if reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("prompting a finished child = %v", err)
	}

	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: "p"}); err != nil {
		t.Fatal(err)
	}
	if active := f.active(t); len(active) != 0 {
		t.Fatalf("still open: %+v", active)
	}
}

func TestOpenSubagentRefusesAChildTheParentDidNotRun(t *testing.T) {
	f := newFixture(t)
	f.startParent(t, "p")
	_, err := f.service.OpenSubagent(t.Context(), nil, AgentSessionOpenSubagentParams{
		Protocol: AgentSessionProtocol, SessionID: "p", ChildSessionID: "stranger",
	})
	if reasonOf(t, err) != ReasonSubagentNotFound {
		t.Fatalf("OpenSubagent = %v", err)
	}
}

func TestContinueSubagentGivesAFinishedChildAFollowUpTask(t *testing.T) {
	f := newFixture(t)
	call := toolStep("Agent", map[string]any{"agent": "explore", "prompt": "find the config"})
	f.startParent(t, "p", call, replyStep("it is in a.toml"), replyStep("thanks"),
		replyStep("timeout is 30s"), replyStep("noted"))
	if _, err := f.service.Prompt(t.Context(), AgentSessionPromptParams{SessionID: "p", Text: "go"}); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the first run's end", func() bool {
		runs := f.runs(t, "p")
		return len(runs) == 1 && runs[0].Status == "completed" && f.childOf(t, "p") == nil
	})
	first := f.runs(t, "p")[0]
	// The user reads the child, then gives it more work.
	if _, err := f.service.OpenSubagent(t.Context(), nil, AgentSessionOpenSubagentParams{
		Protocol: AgentSessionProtocol, SessionID: "p", ChildSessionID: first.ChildSessionID,
	}); err != nil {
		t.Fatal(err)
	}

	started, err := f.service.ContinueSubagent(t.Context(), AgentSessionContinueSubagentParams{
		SessionID: "p", RunID: first.RunID, Prompt: "and the timeout?",
	})
	if err != nil {
		t.Fatal(err)
	}
	if started.ChildSessionID != first.ChildSessionID || started.RunID == first.RunID {
		t.Fatalf("continued = %+v, first = %+v", started, first)
	}
	waitUntil(t, "the second run's end", func() bool {
		runs := f.runs(t, "p")
		return len(runs) == 2 && runs[1].Status == "completed"
	})
	_, err = f.service.ContinueSubagent(t.Context(), AgentSessionContinueSubagentParams{
		SessionID: "p", RunID: "no-such-run", Prompt: "more",
	})
	if reasonOf(t, err) != ReasonSubagentNotFound {
		t.Fatalf("continuing an unknown run = %v", err)
	}
}
