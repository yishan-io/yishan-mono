package session

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

func customMessages(t *testing.T, s *Session) []conversation.Message {
	t.Helper()
	page, err := s.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	var custom []conversation.Message
	for _, message := range page.Messages {
		if message.Role == conversation.RoleCustom {
			custom = append(custom, message)
		}
	}
	return custom
}

func TestDeliverWithoutWakeOnlyJoinsTheContext(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	s := f.open(t, "deliver", f.workspace(t, "deliver"), f.fauxModel(t, 0))

	mustNoErr(t, s.Deliver(Message{Type: "note", Content: "fyi", Details: map[string]string{"k": "v"}}, false))
	custom := customMessages(t, s)
	if len(custom) != 1 || custom[0].CustomType != "note" || !custom[0].Display {
		t.Fatalf("custom messages = %+v", custom)
	}
	if s.IsStreaming() || lastReply(s) != "" {
		t.Fatal("delivering without wake started a turn")
	}
}

func TestDeliverWithWakeStartsATurn(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	s := f.open(t, "wake", f.workspace(t, "wake"), f.fauxModel(t, 0, reply("noted")))

	mustNoErr(t, s.Deliver(Message{Type: "note", Content: "the result is in"}, true))
	deadline := time.Now().Add(10 * time.Second)
	for lastReply(s) != "noted" {
		if time.Now().After(deadline) {
			t.Fatal("the woken session did not reply")
		}
		time.Sleep(10 * time.Millisecond)
	}
	waitIdle(t, s)
	if custom := customMessages(t, s); len(custom) != 1 || custom[0].CustomType != "note" {
		t.Fatalf("custom messages = %+v", custom)
	}
}

func TestDeliverToAStoppedSessionFails(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	s := f.open(t, "closed", f.workspace(t, "closed"), f.fauxModel(t, 0))
	s.Stop()
	if err := s.Deliver(Message{Type: "note", Content: "late"}, true); err == nil {
		t.Fatal("delivered to a stopped session")
	}
}
