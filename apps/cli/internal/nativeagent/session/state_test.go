package session

import (
	"errors"
	"strings"
	"testing"
)

func TestStateReflectsTheSession(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "state")
	model := f.fauxModel(t, 200, longReply(300), reply("steered"))
	session := f.open(t, "st", cwd, model)
	defer session.Stop()
	_, err := session.Prompt(t.Context(), "start", PromptOptions{})
	mustNoErr(t, err)
	waitStreaming(t, session)
	_, err = session.Prompt(t.Context(), "also X", PromptOptions{Delivery: DeliverySteer})
	mustNoErr(t, err)

	state := session.State()
	if state.CWD != cwd || state.Model == nil || state.Model.Provider != model.Provider || state.Model.ID != model.ID {
		t.Fatalf("state = %+v", state)
	}
	if !state.IsStreaming || len(state.Steering) != 1 || state.Steering[0] != "also X" || state.FollowUp == nil {
		t.Fatalf("streaming state = %+v", state)
	}
	waitIdle(t, session)
	if state := session.State(); state.IsStreaming || len(state.Steering) != 0 ||
		!strings.HasSuffix(state.SessionFile, "_st.jsonl") {
		t.Fatalf("idle state = %+v", state)
	}
}

func TestSetModelSwitchesAndRejectsUnknownModels(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	first, second := f.fauxModel(t, 0, reply("one")), f.fauxModel(t, 0, reply("two"))
	session := f.open(t, "m", f.workspace(t, "m"), first)
	defer session.Stop()
	info, err := session.SetModel(second)
	mustNoErr(t, err)
	if info.Provider != second.Provider || session.State().Model.Provider != second.Provider {
		t.Fatalf("SetModel = %+v", info)
	}
	promptAndWait(t, session, "hi")
	if lastReply(session) != "two" {
		t.Fatalf("reply came from %q, want the switched model", lastReply(session))
	}
	var notFound *ModelNotFoundError
	if _, err := session.SetModel(ModelRef{Provider: "nope", ID: "x"}); !errors.As(err, &notFound) {
		t.Fatalf("unknown model: %v", err)
	}
	if _, err := f.Open(
		t.Context(),
		OpenOptions{SessionID: "bad", CWD: f.workspace(t, "bad"), Model: ModelRef{Provider: "nope", ID: "x"}},
	); !errors.As(
		err,
		&notFound,
	) {
		t.Fatalf("open with unknown model: %v", err)
	}
}

func TestSetThinkingLevelReturnsTheLevelInEffect(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "th", f.workspace(t, "th"), f.fauxModel(t, 0, reply("ok")))
	defer session.Stop()
	level, err := session.SetThinkingLevel("high")
	mustNoErr(t, err)
	if level != session.State().ThinkingLevel {
		t.Fatalf("returned %q, state has %q", level, session.State().ThinkingLevel)
	}
}

func TestStatsCountTheTurn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(
		t,
		"sx",
		f.workspace(t, "sx"),
		f.fauxModel(t, 0, callTool("ls", map[string]any{"path": "."}), reply("done")),
	)
	defer session.Stop()
	promptAndWait(t, session, "list")
	stats := session.Stats()
	if stats.UserMessages != 1 || stats.AssistantMessages != 2 || stats.ToolCalls != 1 || stats.Messages == 0 {
		t.Fatalf("stats = %+v", stats)
	}
}

func TestRenameRejectsABlankName(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	session := f.open(t, "rn", f.workspace(t, "rn"), f.fauxModel(t, 0, reply("ok")))
	defer session.Stop()
	if err := session.Rename("   "); !errors.Is(err, ErrEmptyName) {
		t.Fatalf("err = %v", err)
	}
}

func TestNewSessionStartsWithTheDefaultModelAndAResumedOneKeepsItsOwn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	first, second := f.fauxModel(t, 0, reply("one")), f.fauxModel(t, 0, reply("two"))
	defaultModel := second
	f.deps.DefaultModel = func() ModelRef { return defaultModel }
	cwd := f.workspace(t, "d")

	session, err := f.Open(t.Context(), OpenOptions{SessionID: "d", CWD: cwd})
	mustNoErr(t, err)
	if got := session.State().Model; got == nil || got.Provider != second.Provider {
		t.Fatalf("new session model = %+v, want the default %s", got, second.Provider)
	}
	promptAndWait(t, session, "hi")
	session.Stop()

	defaultModel = first
	resumed, err := f.Open(t.Context(), OpenOptions{SessionID: "d", CWD: cwd})
	mustNoErr(t, err)
	defer resumed.Stop()
	if got := resumed.State().Model; got == nil || got.Provider != second.Provider {
		t.Fatalf("resumed session model = %+v, want its own %s", got, second.Provider)
	}
}

func TestAnUnknownDefaultModelLeavesTheChoiceToTheSettings(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	f.deps.DefaultModel = func() ModelRef { return ModelRef{Provider: "nope", ID: "x"} }
	session, err := f.Open(t.Context(), OpenOptions{SessionID: "u", CWD: f.workspace(t, "u")})
	mustNoErr(t, err)
	defer session.Stop()
	if got := session.State().Model; got != nil && got.Provider == "nope" {
		t.Fatalf("session model = %+v", got)
	}
}
