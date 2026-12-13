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
	questions ...ui.Question,
) (string, <-chan []ui.Answer, <-chan error) {
	t.Helper()
	answers, errs := make(chan []ui.Answer, 1), make(chan error, 1)
	go func() {
		answer, err := port.Ask(ctx, questions...)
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
	if err := port.respond(id, []ui.Answer{{Selections: []string{"postgres"}}}); err != nil {
		t.Fatal(err)
	}
	if answer := <-answers; <-errs != nil || answer[0].Selections[0] != "postgres" {
		t.Fatalf("answer = %+v", answer)
	}
	sink.waitFor(t, 2)
	if _, types := sink.delivered(); !slices.Equal(types, []string{"ui_request", "ui_request_end"}) {
		t.Fatalf("events = %v", types)
	}
	if port.oldestPending() != nil {
		t.Fatal("an answered question is still pending")
	}
	if err := port.respond(id, []ui.Answer{{}}); !errors.Is(err, errUIRequestExpired) {
		t.Fatalf("a second answer: %v", err)
	}
}

func TestUIPortTimesOutAndCancels(t *testing.T) {
	port, _ := newTestPort(t)
	answer, err := ui.AskOne(
		t.Context(),
		port,
		ui.Question{Kind: ui.KindText, Text: "name?", Timeout: 20 * time.Millisecond},
	)
	if err != nil || !answer.Cancelled {
		t.Fatalf("timeout = %+v, %v", answer, err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	id, _, errs := askAsync(t, ctx, port, ui.Question{Kind: ui.KindConfirm, Text: "sure?"})
	cancel()
	if err := <-errs; !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel: %v", err)
	}
	if err := port.respond(id, []ui.Answer{{Confirmed: true}}); !errors.Is(err, errUIRequestExpired) {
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
		wg.Go(func() { respondErr = port.respond(id, []ui.Answer{{Text: "x"}}) })
		wg.Go(cancel)
		wg.Wait()
		answer, err := <-answers, <-errs
		if respondErr == nil && (err != nil || answer[0].Text != "x") {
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
	if err := port.respond(first, []ui.Answer{{Text: "a"}}); err != nil {
		t.Fatal(err)
	}
	if pending := port.oldestPending(); pending == nil || pending.Question.Text != "second" {
		t.Fatalf("after answering the first, oldest = %+v", pending)
	}
}

// setOfTwo is a set with a multiple choice that takes own text, and a text question.
func setOfTwo() []ui.Question {
	return []ui.Question{
		{
			Kind: ui.KindChoice, Text: "Which?", Context: "Pick", Options: []ui.Option{{Title: "A"}, {Title: "B"}},
			AllowMultiple: true, AllowFreeform: true,
		},
		{Kind: ui.KindText, Text: "Name?"},
	}
}

func TestUIPortAsksASetAsOneRequest(t *testing.T) {
	port, sink := newTestPort(t)
	id, answers, errs := askAsync(t, t.Context(), port, setOfTwo()...)
	pending := port.oldestPending() // what a client that attaches late gets
	if pending.Question.Text != "Which?" || len(pending.More) != 1 || pending.More[0].Text != "Name?" {
		t.Fatalf("pending = %+v", pending)
	}
	if err := port.respond(id, []ui.Answer{{Selections: []string{"A", "B"}}, {Text: "mine"}}); err != nil {
		t.Fatal(err)
	}
	got := <-answers
	if <-errs != nil || len(got) != 2 || !slices.Equal(got[0].Selections, []string{"A", "B"}) || got[1].Text != "mine" {
		t.Fatalf("answers = %+v", got)
	}
	sink.waitFor(t, 2)
	if _, types := sink.delivered(); !slices.Equal(types, []string{"ui_request", "ui_request_end"}) {
		t.Fatalf("events = %v", types)
	}
}

func TestUIPortRefusesIncompleteAnswersAndKeepsTheSet(t *testing.T) {
	cases := map[string][]ui.Answer{
		"none":              {},
		"too few":           {{Selections: []string{"A"}}},
		"too many":          {{Selections: []string{"A"}}, {Text: "x"}, {Text: "y"}},
		"no pick":           {{}, {Text: "x"}},
		"blank text":        {{Text: "own"}, {Text: "  "}},
		"a later dismissal": {{Selections: []string{"A"}}, {Cancelled: true}},
	}
	port, _ := newTestPort(t)
	id, answers, _ := askAsync(t, t.Context(), port, setOfTwo()...)
	for name, given := range cases {
		if err := port.respond(id, given); !errors.Is(err, errUIAnswersIncomplete) {
			t.Fatalf("%s: %v", name, err)
		}
		if pending := port.oldestPending(); pending == nil || pending.RequestID != id {
			t.Fatalf("%s: the set is no longer pending", name)
		}
	}
	if err := port.respond(id, []ui.Answer{{Text: "own"}, {Text: "x"}}); err != nil {
		t.Fatal(err)
	}
	if got := <-answers; got[0].Text != "own" || got[1].Text != "x" {
		t.Fatalf("answers = %+v", got)
	}
}

func TestUIPortDismissesAndCancelsASetAsAWhole(t *testing.T) {
	port, _ := newTestPort(t)
	id, answers, errs := askAsync(t, t.Context(), port, setOfTwo()...)
	if err := port.respond(id, []ui.Answer{{Cancelled: true}}); err != nil {
		t.Fatal(err)
	}
	if got := <-answers; <-errs != nil || len(got) != 2 || !got[0].Cancelled || !got[1].Cancelled {
		t.Fatalf("dismissed set = %+v", got)
	}
	ctx, cancel := context.WithCancel(t.Context())
	_, _, errs = askAsync(t, ctx, port, setOfTwo()...)
	cancel()
	if err := <-errs; !errors.Is(err, context.Canceled) {
		t.Fatalf("aborted set: %v", err)
	}
	if port.oldestPending() != nil {
		t.Fatal("an aborted set is still pending")
	}
}

func TestChildPortMarksASetWithItsOrigin(t *testing.T) {
	port, _ := newTestPort(t)
	child := childPort{parent: port, origin: UIRequestOrigin{RunID: "run", Role: "explore"}}
	go func() { _, _ = child.Ask(t.Context(), setOfTwo()...) }()
	waitUntil(t, "the set", func() bool { return port.oldestPending() != nil })
	pending := port.oldestPending()
	if pending.Origin == nil || pending.Origin.Role != "explore" || len(pending.More) != 1 {
		t.Fatalf("pending = %+v", pending)
	}
}

// A response that leaves a question out is refused as invalid, not as expired,
// so the client keeps the set open.
func TestRespondUIRefusesAnIncompleteSet(t *testing.T) {
	f := newFixture(t)
	f.start(t, "ask")
	open, err := f.service.lookup("ask")
	if err != nil {
		t.Fatal(err)
	}
	id, answers, _ := askAsync(t, t.Context(), open.ui, setOfTwo()...)
	req := AgentSessionRespondUIParams{SessionID: "ask", RequestID: id, Answer: UIAnswer{Selections: []string{"A"}}}
	if _, err := f.service.RespondUI(t.Context(), req); reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("one answer for two questions: %v", err)
	}
	req.MoreAnswers = []UIAnswer{{Text: "zhe"}}
	if _, err := f.service.RespondUI(t.Context(), req); err != nil {
		t.Fatal(err)
	}
	if got := <-answers; got[0].Selections[0] != "A" || got[1].Text != "zhe" {
		t.Fatalf("answers = %+v", got)
	}
}
