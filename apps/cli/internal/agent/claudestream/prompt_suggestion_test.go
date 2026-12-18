package claudestream

import (
	"os"
	"slices"
	"strings"
	"sync"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// suggestionLine is what Claude Code 2.1.346 sends after a turn.
const suggestionLine = `{"type":"prompt_suggestion","suggestion":"now show the zero divisor test",` +
	`"uuid":"6f1c","session_id":"00000000-0000-4000-8000-000000000001"}`

func TestTranslator_offersThePromptSuggestionAfterATurn(t *testing.T) {
	tr := NewTranslator()
	tr.Handle([]byte(`{"type":"system","subtype":"init","model":"m"}`))
	tr.Handle([]byte(`{"type":"result","subtype":"success","num_turns":1}`))

	events := tr.Handle([]byte(suggestionLine))
	want := conversation.EventPromptSuggestion{Text: "now show the zero divisor test"}
	if len(events) != 1 || events[0] != want {
		t.Fatalf("events = %+v", events)
	}
}

func TestTranslator_dropsASuggestionOnceTheNextTurnRuns(t *testing.T) {
	tr := NewTranslator()
	tr.Handle([]byte(`{"type":"system","subtype":"init","model":"m"}`))
	if events := tr.Handle([]byte(suggestionLine)); len(events) != 0 {
		t.Fatalf("events = %+v", events)
	}
}

func TestTranslator_dropsAnEmptySuggestion(t *testing.T) {
	if events := NewTranslator().Handle([]byte(`{"type":"prompt_suggestion","suggestion":"  "}`)); len(events) != 0 {
		t.Fatalf("events = %+v", events)
	}
}

func TestSession_asksForSuggestionsOnlyWhileTheSettingIsOn(t *testing.T) {
	enabled := false
	s := &Session{opts: Options{
		Transcript:        func() (string, error) { return "", nil },
		PromptSuggestions: func() bool { return enabled },
	}}
	for _, on := range []bool{false, true} {
		enabled = on
		args, err := s.startArgsLocked()
		if err != nil {
			t.Fatal(err)
		}
		if got := slices.Contains(args, "--prompt-suggestions"); got != on {
			t.Fatalf("setting %v: args = %v", on, args)
		}
	}
}

func TestSession_startsAgainWhenTheSuggestionSettingChanged(t *testing.T) {
	var mu sync.Mutex
	enabled := false
	setting := func() bool { mu.Lock(); defer mu.Unlock(); return enabled }
	limits := &limitsChange{}
	session, rec, argsFile := openFake(t, fakeSetup{
		fixture: "plain_turn", prepare: limits.prepare, promptSuggestions: setting,
	})
	if _, err := session.Prompt(t.Context(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	mu.Lock()
	enabled = true
	mu.Unlock()
	if _, err := session.Prompt(t.Context(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 2)
	args, _ := os.ReadFile(argsFile)
	if limits.startCount() != 2 || !strings.Contains(string(args), "--prompt-suggestions true") {
		t.Fatalf("%d starts, args %s; want a second start that suggests", limits.startCount(), args)
	}
}
