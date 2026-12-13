package service

import (
	"context"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
)

func (f *fixture) openScheduled(t *testing.T, sessionID string) (AgentSessionAttachResult, error) {
	t.Helper()
	return f.service.OpenScheduled(t.Context(), nil, AgentSessionOpenScheduledParams{
		Protocol: AgentSessionProtocol, SessionID: sessionID, TabID: "view", WorkspaceID: "w1", CWD: f.cwd,
	})
}

func TestOpenScheduledShowsAFinishedRunReadOnly(t *testing.T) {
	f := newFixture(t)
	run := f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{}, textStep("all good")))
	if _, err := f.service.RunScheduled(t.Context(), run); err != nil {
		t.Fatal(err)
	}
	opened, err := f.openScheduled(t, run.SessionID)
	if err != nil || opened.Snapshot.SessionID != run.SessionID || opened.Snapshot.Name != run.Title {
		t.Fatalf("open = %+v, %v", opened.Snapshot, err)
	}
	checkNoSideQuestions(t, f, opened.Snapshot)
	page, err := f.service.GetMessages(t.Context(), AgentSessionGetMessagesParams{SessionID: run.SessionID})
	if err != nil || len(page.Messages) != 2 {
		t.Fatalf("messages = %+v, %v", page, err)
	}
	if _, err := f.service.Prompt(
		t.Context(),
		AgentSessionPromptParams{SessionID: run.SessionID, Text: "more"},
	); err == nil {
		t.Fatal("a scheduled run's session took a prompt")
	}
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: run.SessionID}); err != nil {
		t.Fatal(err)
	}
	if active := f.active(t); len(active) != 0 {
		t.Fatalf("the view stayed open: %+v", active)
	}
}

func TestOpenScheduledRefusesOtherSessions(t *testing.T) {
	f := newFixture(t)
	if _, err := f.openScheduled(t, "never-ran"); reasonOf(t, err) != ReasonSessionNotFound {
		t.Fatalf("unknown run: %v", err)
	}
	f.start(t, "chat")
	if _, err := f.openScheduled(t, "chat"); err == nil {
		t.Fatal("a chat opened as a scheduled run")
	}
}

func TestClosingTheViewOfARunningJobLetsTheRunGoOn(t *testing.T) {
	f := newFixture(t)
	asked := make(chan struct{})
	run := f.scheduledRun(scheduledModel(t, f, ai.FauxConfig{TokensPerSecond: 5}, slowStep(asked)))
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() {
		_, err := f.service.RunScheduled(ctx, run)
		done <- err
	}()
	<-asked
	if _, err := f.openScheduled(t, run.SessionID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.service.Stop(t.Context(), AgentSessionRef{SessionID: run.SessionID}); err != nil {
		t.Fatal(err)
	}
	if active := f.active(t); len(active) != 1 {
		t.Fatalf("closing the view stopped the run: %+v", active)
	}
	select {
	case err := <-done:
		t.Fatalf("the run ended when its view closed: %v", err)
	default:
	}
	cancel()
	<-done
}
