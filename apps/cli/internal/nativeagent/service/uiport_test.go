package service

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/ui"
)

func newTestPort(t *testing.T) (*uiPort, *recordingSink) {
	t.Helper()
	sink := &recordingSink{}
	events := newEventLog("s", "t", "w", sink)
	t.Cleanup(events.close)
	return newUIPort(events), sink
}

// askAsync asks on a goroutine and returns the outcome channel once the
// question is pending.
func askAsync(
	t *testing.T,
	ctx context.Context,
	port *uiPort,
	question ui.Question,
) (string, <-chan ui.Answer, <-chan error) {
	t.Helper()
	answers, errs := make(chan ui.Answer, 1), make(chan error, 1)
	go func() {
		answer, err := port.Ask(ctx, question)
		answers <- answer
		errs <- err
	}()
	for range 200 {
		if pending := port.oldestPending(); pending != nil {
			return pending.RequestID, answers, errs
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("the question never became pending")
	return "", nil, nil
}

func TestUIPortRoundTrip(t *testing.T) {
	port, sink := newTestPort(t)
	question := ui.Question{
		Kind:    ui.KindChoice,
		Text:    "Which DB?",
		Options: []ui.Option{{Title: "sqlite"}, {Title: "postgres", Description: "bigger"}},
	}
	id, answers, errs := askAsync(t, t.Context(), port, question)
	pending := port.oldestPending()
	if pending.Question.Text != "Which DB?" || pending.Question.Options[1].Description != "bigger" {
		t.Fatalf("pending = %+v", pending)
	}
	if err := port.respond(id, ui.Answer{Selections: []string{"postgres"}}); err != nil {
		t.Fatal(err)
	}
	if answer := <-answers; <-errs != nil || answer.Selections[0] != "postgres" {
		t.Fatalf("answer = %+v", answer)
	}
	sink.waitFor(t, 2)
	if _, types := sink.delivered(); !slices.Equal(types, []string{"ui_request", "ui_request_end"}) {
		t.Fatalf("events = %v", types)
	}
	if port.oldestPending() != nil {
		t.Fatal("an answered question is still pending")
	}
	if err := port.respond(id, ui.Answer{}); !errors.Is(err, errUIRequestExpired) {
		t.Fatalf("a second answer: %v", err)
	}
}

func TestUIPortTimesOutAndCancels(t *testing.T) {
	port, _ := newTestPort(t)
	answer, err := port.Ask(t.Context(), ui.Question{Kind: ui.KindText, Text: "name?", Timeout: 20 * time.Millisecond})
	if err != nil || !answer.Cancelled {
		t.Fatalf("timeout = %+v, %v", answer, err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	id, _, errs := askAsync(t, ctx, port, ui.Question{Kind: ui.KindConfirm, Text: "sure?"})
	cancel()
	if err := <-errs; !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel: %v", err)
	}
	if err := port.respond(id, ui.Answer{Confirmed: true}); !errors.Is(err, errUIRequestExpired) {
		t.Fatalf("answer after cancel: %v", err)
	}
}

// An answer racing a cancellation decides the outcome only if it claimed the
// question first; either way the question ends once.
func TestUIPortAnswerRacingCancellationEndsOnce(t *testing.T) {
	for range 200 {
		port, sink := newTestPort(t)
		ctx, cancel := context.WithCancel(t.Context())
		id, answers, errs := askAsync(t, ctx, port, ui.Question{Kind: ui.KindText, Text: "?"})
		var wg sync.WaitGroup
		var respondErr error
		wg.Go(func() { respondErr = port.respond(id, ui.Answer{Text: "x"}) })
		wg.Go(cancel)
		wg.Wait()
		answer, err := <-answers, <-errs
		if respondErr == nil && (err != nil || answer.Text != "x") {
			t.Fatalf("the claimed answer was lost: %+v, %v", answer, err)
		}
		if respondErr != nil && !errors.Is(err, context.Canceled) {
			t.Fatalf("cancellation won but Ask returned %+v, %v", answer, err)
		}
		sink.waitFor(t, 2)
		if _, types := sink.delivered(); !slices.Equal(types, []string{"ui_request", "ui_request_end"}) {
			t.Fatalf("events = %v", types)
		}
	}
}

func TestUIPortOldestPendingIsTheFirstAsked(t *testing.T) {
	port, _ := newTestPort(t)
	first, _, _ := askAsync(t, t.Context(), port, ui.Question{Kind: ui.KindText, Text: "first"})
	go func() { _, _ = port.Ask(t.Context(), ui.Question{Kind: ui.KindText, Text: "second"}) }()
	time.Sleep(20 * time.Millisecond)
	if pending := port.oldestPending(); pending.RequestID != first {
		t.Fatalf("oldest = %+v", pending)
	}
	if err := port.respond(first, ui.Answer{Text: "a"}); err != nil {
		t.Fatal(err)
	}
	if pending := port.oldestPending(); pending == nil || pending.Question.Text != "second" {
		t.Fatalf("after answering the first, oldest = %+v", pending)
	}
}
