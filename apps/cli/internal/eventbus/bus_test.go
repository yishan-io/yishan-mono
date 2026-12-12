package eventbus

import (
	"testing"
	"time"
)

func TestBus_Publish_DoesNotUnsubscribeSlowSubscriberOnOverflow(t *testing.T) {
	bus := New()
	subscriptionID, events := bus.Subscribe()
	defer bus.Unsubscribe(subscriptionID)

	for i := 0; i < 128; i++ {
		bus.Publish(Event{Topic: "fill"})
	}

	bus.Publish(Event{Topic: "overflow"})

	for i := 0; i < 128; i++ {
		select {
		case <-events:
		case <-time.After(time.Second):
			t.Fatalf("timed out draining buffered event %d", i)
		}
	}

	bus.Publish(Event{Topic: "after-overflow"})

	select {
	case event := <-events:
		if event.Topic != "after-overflow" {
			t.Fatalf("event topic = %q, want %q", event.Topic, "after-overflow")
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for event after overflow")
	}
}
