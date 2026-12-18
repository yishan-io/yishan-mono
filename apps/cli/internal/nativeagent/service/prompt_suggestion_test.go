package service

import (
	"context"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/ui"
)

// suggesterSetup is a ys chat's event log with a suggester whose requests
// answer with what release gets.
type suggesterSetup struct {
	events  *eventLog
	sink    *recordingSink
	ui      *uiPort
	asked   atomic.Int32
	release chan string
}

func newSuggesterSetup(t *testing.T, enabled bool, watched bool) *suggesterSetup {
	t.Helper()
	f := &suggesterSetup{sink: &recordingSink{}, release: make(chan string, 1)}
	var sink eventSink
	if watched {
		sink = f.sink
	}
	f.events = newEventLog("s1", "t1", "w1", sink)
	f.ui = newUIPort(f.events)
	suggester := &promptSuggester{
		enabled: func() bool { return enabled }, events: f.events, ui: f.ui,
		suggest: func(ctx context.Context) (string, error) {
			f.asked.Add(1)
			select {
			case text := <-f.release:
				return text, nil
			case <-ctx.Done():
				return "", ctx.Err()
			}
		},
	}
	f.events.observe(suggester.observe)
	t.Cleanup(func() { suggester.drop(true); f.events.close() })
	return f
}

func (f *suggesterSetup) types() []string {
	_, types := f.sink.delivered()
	return types
}

func (f *suggesterSetup) waitAsked(t *testing.T, n int32) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for f.asked.Load() < n {
		if time.Now().After(deadline) {
			t.Fatalf("asked %d times, want %d", f.asked.Load(), n)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestPromptSuggesterOffersTheSuggestionAfterARun(t *testing.T) {
	f := newSuggesterSetup(t, true, true)
	f.events.append(AgentStartEvent{})
	f.events.append(AgentSettledEvent{})
	f.waitAsked(t, 1)
	f.release <- "now run the tests"
	f.sink.waitFor(t, 3)
	if got := f.types(); !slices.Equal(got, []string{"agent_start", "agent_settled", "prompt_suggestion"}) {
		t.Fatalf("events = %v", got)
	}
}

func TestPromptSuggesterDropsASuggestionOnceTheNextRunStarted(t *testing.T) {
	f := newSuggesterSetup(t, true, true)
	f.events.append(AgentSettledEvent{})
	f.waitAsked(t, 1)
	f.events.append(AgentStartEvent{})
	f.release <- "too late"
	f.events.append(TurnStartEvent{})
	f.sink.waitFor(t, 3)
	time.Sleep(50 * time.Millisecond)
	if got := f.types(); slices.Contains(got, "prompt_suggestion") {
		t.Fatalf("events = %v", got)
	}
}

func TestPromptSuggesterAsksOnlyWhenSomeoneWouldSeeIt(t *testing.T) {
	for name, f := range map[string]*suggesterSetup{
		"setting off": newSuggesterSetup(t, false, true),
		"not watched": newSuggesterSetup(t, true, false),
	} {
		f.events.append(AgentSettledEvent{})
		time.Sleep(20 * time.Millisecond)
		if f.asked.Load() != 0 {
			t.Errorf("%s: asked for a suggestion", name)
		}
	}

	f := newSuggesterSetup(t, true, true)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() { _, _ = f.ui.Ask(ctx, ui.Question{Kind: ui.KindConfirm, Text: "go on?"}) }()
	f.sink.waitFor(t, 1) // the question is asked
	f.events.append(AgentSettledEvent{})
	time.Sleep(20 * time.Millisecond)
	if f.asked.Load() != 0 {
		t.Error("asked for a suggestion while a question waits")
	}
}
