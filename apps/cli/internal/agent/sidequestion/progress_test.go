package sidequestion_test

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/eventbus"
)

func (f *fixture) nextEvent(t *testing.T) eventbus.Event {
	t.Helper()
	select {
	case event := <-f.events:
		return event
	case <-time.After(5 * time.Second):
		t.Fatal("no event")
		return eventbus.Event{}
	}
}

func TestService_TellsTheTextSoFar(t *testing.T) {
	f := newFixture(t)
	item, asked := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	asked.onText("Be")
	asked.onText("Bec")
	asked.onText("Because")
	exchange := f.last(t)
	if exchange.State != sidequestion.StateRunning || exchange.Answer != "Because" {
		t.Fatalf("a panel opened now shows %+v", exchange)
	}
	// The first text goes out at once; those within the interval are one event.
	for _, text := range []string{"Be", "Because"} {
		want := sidequestion.Progress{
			SessionID: "s1", SideQuestionID: item.ID, ExchangeID: exchange.ID, Text: text,
		}
		if event := f.nextEvent(t); event.Topic != eventbus.TopicSideQuestionProgress || event.Payload != want {
			t.Fatalf("event = %+v, want %+v", event, want)
		}
	}
}

func TestService_SendsNoProgressAfterTheEnd(t *testing.T) {
	f := newFixture(t)
	item, asked := f.ask(t, sidequestion.AskParams{SessionID: "s1", Question: "why?"})
	asked.onText("Be")
	f.nextEvent(t)
	asked.onText("Because") // waits for the interval
	if _, err := f.Cancel(t.Context(), sidequestion.RefParams{SideQuestionID: item.ID}); err != nil {
		t.Fatal(err)
	}
	for f.nextEvent(t).Topic != eventbus.TopicSideQuestionChanged { // the waiting text may still come first
	}
	asked.onText("Because of")
	time.Sleep(250 * time.Millisecond)
	if len(f.events) != 0 {
		t.Fatalf("event after the end: %+v", <-f.events)
	}
	if got := f.last(t); got.State != sidequestion.StateCancelled || got.Answer != "" {
		t.Fatalf("exchange = %+v, want it cancelled and empty", got)
	}
}
