package service

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/canceltest"
)

// scheduledModel registers a scripted model and returns its "provider/id".
func scheduledModel(t *testing.T, f *fixture, config ai.FauxConfig, steps ...ai.FauxResponseStep) string {
	t.Helper()
	config.ProviderID, config.Model = "fauxscheduled", "m"
	faux := ai.NewFauxProvider(config)
	faux.SetResponses(steps)
	if err := f.service.deps.Agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()); err != nil {
		t.Fatal(err)
	}
	return "fauxscheduled/m"
}

func textStep(text string) ai.FauxResponseStep {
	return ai.FauxStaticStep(ai.FauxResponse{Content: []ai.FauxContentBlock{ai.FauxText(text)}, StopReason: "stop"})
}

func (f *fixture) scheduledRun(model string) ScheduledRun {
	return ScheduledRun{
		SessionID:   "run-session",
		WorkspaceID: "w1",
		CWD:         f.cwd,
		Title:       "Scheduled: nightly",
		Prompt:      "check",
		Model:       model,
	}
}

func TestRunScheduledReturnsTheLastReplyAndKeepsTheSessionApart(t *testing.T) {
	f := newFixture(t)
	activity := &recordedActivity{}
	f.service.deps.Activity = activity
	run := f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{}, textStep("all good")))
	result, err := f.service.RunScheduled(t.Context(), run)
	if err != nil || result.Reply != "all good" || result.SessionID != run.SessionID {
		t.Fatalf("result = %+v, %v", result, err)
	}
	if active := f.active(t); len(active) != 0 {
		t.Fatalf("the session stayed open: %+v", active)
	}
	listed, err := f.service.ListSessions(t.Context(), AgentSessionListSessionsParams{CWD: f.cwd})
	if err != nil || len(listed.Sessions) != 0 {
		t.Fatalf("the run shows among the sessions: %+v, %v", listed, err)
	}
	found, err := filepath.Glob(
		filepath.Join(f.service.deps.Agent.SessionDirFor(f.cwd), "scheduled", "*_run-session.jsonl"),
	)
	if err != nil || len(found) != 1 {
		t.Fatalf("scheduled transcript = %v, %v", found, err)
	}
	if len(activity.changes) == 0 || !activity.changes[len(activity.changes)-1].Scheduled {
		t.Fatalf("run changes are not marked scheduled: %+v", activity.changes)
	}
}

func TestRunScheduledStopsWhenItsContextEnds(t *testing.T) {
	f := newFixture(t)
	asked := make(chan struct{})
	run := f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{TokensPerSecond: 5}, slowStep(asked)))
	ctx, cancel := context.WithCancel(t.Context())
	go func() {
		<-asked
		if active := f.active(t); len(active) != 1 || !active[0].Scheduled {
			t.Errorf("active while running = %+v, want it marked scheduled", active)
		}
		cancel()
	}()
	started := time.Now()
	result, err := f.service.RunScheduled(ctx, run)
	if !errors.Is(err, context.Canceled) || result.SessionID != run.SessionID {
		t.Fatalf("result = %+v, %v", result, err)
	}
	if elapsed := time.Since(started); elapsed > canceltest.Bound+5*time.Second {
		t.Fatalf("the run outlived its context by %s", elapsed)
	}
	if active := f.active(t); len(active) != 0 {
		t.Fatalf("the session stayed open: %+v", active)
	}
}

func TestRunScheduledFailsAModelError(t *testing.T) {
	f := newFixture(t)
	failing := ai.FauxStaticStep(ai.FauxResponse{StopReason: "error", ErrorMessage: "quota exceeded"})
	result, err := f.service.RunScheduled(t.Context(), f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{}, failing)))
	if err == nil || err.Error() != "quota exceeded" || result.SessionID == "" {
		t.Fatalf("result = %+v, %v", result, err)
	}
}

func TestRunScheduledFailsWithoutTheAgentOrTheWorkspace(t *testing.T) {
	off := Unavailable(errors.New("no home"))
	if _, err := off.RunScheduled(t.Context(), ScheduledRun{SessionID: "s"}); err == nil {
		t.Fatal("an unavailable agent ran a scheduled job")
	}
	f := newFixture(t)
	run := f.scheduledRun("")
	run.WorkspaceID = "gone"
	if result, err := f.service.RunScheduled(t.Context(), run); err == nil || result.SessionID != "" {
		t.Fatalf("unknown workspace = %+v, %v", result, err)
	}
}

func TestRunScheduledListsTheFoldersTheRunWasRefused(t *testing.T) {
	f := newFixture(t)
	var asked string
	f.service.deps.BlockedWrites = func(_ context.Context, sessionID string) string {
		asked = sessionID
		return "Yishan's write limits blocked writes to these folders:\n- /x (bash)"
	}
	run := f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{}, textStep("done")))
	result, err := f.service.RunScheduled(t.Context(), run)
	want := "done\n\nYishan's write limits blocked writes to these folders:\n- /x (bash)"
	if err != nil || result.Reply != want || asked != run.SessionID {
		t.Fatalf("result = %+v, %v (asked for %q), want the reply and the folders", result, err, asked)
	}
}
