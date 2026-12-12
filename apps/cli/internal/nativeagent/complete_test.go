package nativeagent

import (
	"errors"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

// Complete answers from the named model, outside any session.
func TestCompleteAnswersFromTheNamedModel(t *testing.T) {
	f := newFixture(t)
	model := f.fauxModel(t, reply(`{"operations": []}`))
	answer, err := f.agent.Complete(t.Context(), model.Provider+"/"+model.ID, "system", "prompt")
	if err != nil || answer != `{"operations": []}` {
		t.Fatalf("answer %q, err %v", answer, err)
	}
	if _, err := f.agent.Complete(t.Context(), "nobody/none", "s", "p"); !errors.Is(err, ErrNoModel) {
		t.Fatalf("an unknown model: %v", err)
	}
}

// An error names the provider and the model, not the provider's contents.
func TestCompleteErrorNamesTheModel(t *testing.T) {
	f := newFixture(t)
	model := f.fauxModel(t, ai.FauxStaticStep(ai.FauxResponse{StopReason: "error", ErrorMessage: "quota used up"}))
	_, err := f.agent.Complete(t.Context(), model.Provider+"/"+model.ID, "system", "prompt")
	if want := "ys agent: " + model.Provider + "/" + model.ID + ": quota used up"; err == nil || err.Error() != want {
		t.Fatalf("error = %v, want %q", err, want)
	}
}

// TranscriptSince reads a stored session's messages after a mark.
func TestTranscriptSinceReadsAfterTheMark(t *testing.T) {
	f := newFixture(t)
	model := f.fauxModel(t, reply("first answer"), reply("second answer"))
	opened := f.open(t, "s1", f.workspace(t, "w"), model)
	t.Cleanup(func() { opened.Stop() })
	promptAndWait(t, opened, "first question")

	turns, mark, err := f.agent.TranscriptSince("s1", "")
	if err != nil || len(turns) != 2 || turns[0].Role != "user" || turns[0].Text != "first question" ||
		turns[1].Text != "first answer" || mark == "" {
		t.Fatalf("turns %+v, mark %q, err %v", turns, mark, err)
	}
	promptAndWait(t, opened, "second question")
	turns, next, err := f.agent.TranscriptSince("s1", mark)
	if err != nil || len(turns) != 2 || turns[0].Text != "second question" || next == mark {
		t.Fatalf("after the mark: turns %+v, mark %q, err %v", turns, next, err)
	}
	if turns, _, err := f.agent.TranscriptSince("unknown", ""); err != nil || turns != nil {
		t.Fatalf("an unknown session: %+v, %v", turns, err)
	}
}
