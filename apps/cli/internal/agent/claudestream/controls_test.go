package claudestream

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
)

func TestSession_listsTheModelsTheCLIOffers(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "set_model"})
	models := session.Models()
	if len(models) != 3 || models[1].Value != "opus" || models[1].Resolved != "claude-opus-5-5" {
		t.Fatalf("models = %+v", models)
	}
	if got := strings.Join(models[1].EffortLevels, ","); got != "low,medium,high,xhigh,max" {
		t.Fatalf("effort levels = %s", got)
	}
	if models[0].Value != "default" || models[0].Name != "Default · Opus 5.5" {
		t.Fatalf("default model = %+v", models[0])
	}
}

func TestDefaultModelName_keepsTheCLINameWithoutAModelInTheDescription(t *testing.T) {
	if got := defaultModelName("Default (recommended)", ""); got != "Default (recommended)" {
		t.Fatalf("name = %q", got)
	}
}

func TestSession_setModelRunsTheNextTurnAndSurvivesARespawn(t *testing.T) {
	session, rec, argsFile := openFake(t, fakeSetup{fixture: "set_model"})
	if _, err := session.Prompt(context.Background(), "first", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	model, err := session.SetModel(context.Background(), "sonnet")
	if err != nil || model.Resolved != "claude-sonnet-5-5" {
		t.Fatalf("set model = %+v, %v", model, err)
	}
	if got := session.State().Model; got != "claude-sonnet-5-5" {
		t.Fatalf("state model = %s", got)
	}
	if _, err := session.Prompt(context.Background(), "second", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 2)
	if got := session.Models()[0].ContextWindow; got != 0 {
		t.Fatalf("default model window = %d, want unknown", got)
	}

	reapNow(t, session)
	if _, err := session.SetEffort(context.Background(), "high"); err != nil {
		t.Fatalf("set effort: %v", err)
	}
	reapNow(t, session)
	if _, err := session.SetEffort(context.Background(), "high"); err != nil {
		t.Fatalf("set effort again: %v", err)
	}
	if args, _ := os.ReadFile(argsFile); !strings.Contains(string(args), "--model sonnet --effort high") {
		t.Fatalf("respawn args = %s", args)
	}
	if session.State().Effort != "high" {
		t.Fatalf("effort = %q", session.State().Effort)
	}
}

func TestSession_setEffortRefusesALevelTheModelLacks(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "set_model"})
	if _, err := session.SetModel(context.Background(), "opus"); err != nil {
		t.Fatal(err)
	}
	if _, err := session.SetEffort(context.Background(), "minimal"); !errors.Is(err, ErrUnsupportedEffort) {
		t.Fatalf("set effort minimal: %v", err)
	}
	if _, err := session.SetEffort(context.Background(), "xhigh"); err != nil {
		t.Fatalf("set effort xhigh: %v", err)
	}
}

func TestTranslator_keepsTheContextWindowsResultsReport(t *testing.T) {
	translator := NewTranslator()
	for _, l := range loadFixture(t, "set_model").lines {
		if l.Dir == "recv" {
			translator.Handle(l.Msg)
		}
	}
	if got := translator.ContextWindows["claude-sonnet-5-5"]; got != 1000000 {
		t.Fatalf("sonnet window = %d", got)
	}
}

// reapNow ends the session's idle process as the idle timer would.
func reapNow(t *testing.T, session *Session) {
	t.Helper()
	session.mu.Lock()
	proc := session.proc
	session.mu.Unlock()
	session.reap(proc)
	<-proc.done
}
