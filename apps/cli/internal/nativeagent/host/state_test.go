package host

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/provider"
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
	if state := session.State(); state.IsStreaming || len(state.Steering) != 0 || !strings.HasSuffix(state.SessionFile, "_st.jsonl") {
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
	if _, err := f.host.Open(t.Context(), OpenOptions{SessionID: "bad", CWD: f.workspace(t, "bad"), Model: ModelRef{Provider: "nope", ID: "x"}}); !errors.As(err, &notFound) {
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
	session := f.open(t, "sx", f.workspace(t, "sx"), f.fauxModel(t, 0, callTool("ls", map[string]any{"path": "."}), reply("done")))
	defer session.Stop()
	promptAndWait(t, session, "list")
	stats := session.Stats()
	if stats.UserMessages != 1 || stats.AssistantMessages != 2 || stats.ToolCalls != 1 || stats.Messages == 0 {
		t.Fatalf("stats = %+v", stats)
	}
}

func TestListSessionsSummarisesTranscripts(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "history")
	model := f.fauxModel(t, 0, reply("a"), reply("b"))
	older := f.open(t, "older", cwd, model)
	promptAndWait(t, older, "first   question\nspanning lines")
	older.Stop()
	newer := f.open(t, "newer", cwd, model)
	promptAndWait(t, newer, "second question")
	mustNoErr(t, newer.Rename("Refactor plan"))
	newer.Stop()
	past := time.Now().Add(-time.Hour)
	mustNoErr(t, os.Chtimes(older.Path(), past, past))
	mustNoErr(t, os.WriteFile(filepath.Join(f.host.SessionDirFor(cwd), "notes.txt"), []byte("ignored"), 0o644))

	summaries, err := f.host.ListSessions(cwd)
	mustNoErr(t, err)
	if len(summaries) != 2 || summaries[0].SessionID != "newer" || summaries[1].SessionID != "older" {
		t.Fatalf("summaries = %+v", summaries)
	}
	if got := summaries[0]; got.Name != "Refactor plan" || got.PreviewText != "second question" || got.Model != model.Provider+"/"+model.ID || got.CWD != cwd || got.Timestamp.IsZero() {
		t.Fatalf("newer summary = %+v", got)
	}
	if got := summaries[1].PreviewText; got != "first question spanning lines" {
		t.Fatalf("preview = %q", got)
	}
	if empty, err := f.host.ListSessions(f.workspace(t, "never-used")); err != nil || len(empty) != 0 {
		t.Fatalf("empty cwd = %v, %v", empty, err)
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

func TestProvidersAPIKeysAndModels(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	faux := f.fauxModel(t, 0, reply("ok"))
	models, err := f.host.Providers().Models(t.Context())
	mustNoErr(t, err)
	if !containsModel(models, faux) {
		t.Fatalf("models = %+v, want the faux model", models)
	}
	mustNoErr(t, f.host.Providers().SaveAPIKey(t.Context(), "deepseek", "sk-test", map[string]string{"REGION": "x"}))
	if provider := findProvider(t, f.host, "deepseek"); !provider.Configured || provider.Type != "api_key" {
		t.Fatalf("deepseek after save = %+v", provider)
	}
	credential, err := f.host.opts.Credentials.Read(t.Context(), "deepseek")
	if err != nil || credential == nil || credential.Key != "sk-test" || credential.Env["REGION"] != "x" {
		t.Fatalf("stored credential = %+v, %v", credential, err)
	}
	mustNoErr(t, f.host.Providers().Remove(t.Context(), "deepseek"))
	if provider := findProvider(t, f.host, "deepseek"); provider.Type != "" {
		t.Fatalf("deepseek after remove = %+v", provider)
	}
	if err := f.host.Providers().SaveAPIKey(t.Context(), "deepseek", " ", nil); !errors.Is(err, provider.ErrInvalidAPIKey) {
		t.Fatalf("blank key: %v", err)
	}
}

func containsModel(models []provider.ModelInfo, ref ModelRef) bool {
	for _, model := range models {
		if model.Provider == ref.Provider && model.ID == ref.ID {
			return true
		}
	}
	return false
}

func findProvider(t *testing.T, h *Host, id string) provider.Provider {
	t.Helper()
	providers, err := h.Providers().List(t.Context())
	mustNoErr(t, err)
	for _, provider := range providers {
		if provider.ID == id {
			return provider
		}
	}
	t.Fatalf("provider %s not listed in %+v", id, providers)
	return provider.Provider{}
}
