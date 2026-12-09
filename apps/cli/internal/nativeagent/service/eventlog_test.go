package service

import (
	"encoding/json"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/rpc"
)

// recordingSink records delivered envelopes and can be made to fail.
type recordingSink struct {
	mu      sync.Mutex
	seqs    []uint64
	types   []string
	failing bool
}

func (s *recordingSink) Notify(method string, params any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.failing {
		return errors.New("connection closed")
	}
	payload := params.(map[string]any)
	if method != rpc.MethodFrontendEventsStream || payload["topic"] != AgentSessionEventTopic {
		panic("unexpected notification " + method)
	}
	var envelope struct {
		Seq   uint64 `json:"seq"`
		Event struct {
			Type string `json:"type"`
		} `json:"event"`
	}
	if err := json.Unmarshal(payload["payload"].(json.RawMessage), &envelope); err != nil {
		panic(err)
	}
	s.seqs = append(s.seqs, envelope.Seq)
	s.types = append(s.types, envelope.Event.Type)
	return nil
}

func (s *recordingSink) delivered() ([]uint64, []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.seqs), slices.Clone(s.types)
}

func (s *recordingSink) waitFor(t *testing.T, count int) []uint64 {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if seqs, _ := s.delivered(); len(seqs) >= count {
			return seqs
		}
		time.Sleep(5 * time.Millisecond)
	}
	seqs, _ := s.delivered()
	t.Fatalf("delivered %v, want %d events", seqs, count)
	return nil
}

func seqRange(from, to uint64) []uint64 {
	var out []uint64
	for seq := from; seq <= to; seq++ {
		out = append(out, seq)
	}
	return out
}

func TestEventLogDeliversInOrderFromOne(t *testing.T) {
	sink := &recordingSink{}
	events := newEventLog("s", "t", "w", sink)
	defer events.close()
	for i := range 50 {
		events.append(TurnStartEvent{TurnIndex: i})
	}
	if got := sink.waitFor(t, 50); !slices.Equal(got, seqRange(1, 50)) {
		t.Fatalf("delivered %v", got)
	}
	if events.last() != 50 {
		t.Fatalf("last = %d", events.last())
	}
}

func TestEventLogReplaysAfterASeq(t *testing.T) {
	events := newEventLog("s", "t", "w", nil) // no connection yet: events wait
	defer events.close()
	for i := range 5 {
		events.append(TurnStartEvent{TurnIndex: i})
	}
	sink := &recordingSink{}
	replay, complete, last := events.bind(sink, 2)
	if !complete || last != 5 || len(replay) != 3 || replay[0].Seq != 3 || replay[2].Seq != 5 {
		t.Fatalf("replay = %+v complete=%v last=%d", replay, complete, last)
	}
	events.append(AgentEndEvent{})
	if got := sink.waitFor(t, 1); !slices.Equal(got, []uint64{6}) {
		t.Fatalf("after bind the sink got %v, want only the new event (the replay travels in the attach result)", got)
	}
	if again, complete, _ := events.bind(&recordingSink{}, 99); !complete || len(again) != 0 {
		t.Fatalf("a client ahead of the log got %v", again)
	}
}

func TestEventLogReportsAnIncompleteReplayOnceEventsAreDropped(t *testing.T) {
	events := newEventLog("s", "t", "w", nil)
	defer events.close()
	for i := range maxBufferedEvents + 10 {
		events.append(TurnStartEvent{TurnIndex: i})
	}
	if _, complete, _ := events.bind(&recordingSink{}, 5); complete {
		t.Fatal("replay claimed complete after older events were dropped")
	}
	if replay, complete, _ := events.bind(&recordingSink{}, 10); !complete || len(replay) != maxBufferedEvents {
		t.Fatalf("replay from the oldest kept event: complete=%v len=%d", complete, len(replay))
	}
}

func TestEventLogDropsAFailingConnectionAndResumesOnAttach(t *testing.T) {
	broken := &recordingSink{failing: true}
	events := newEventLog("s", "t", "w", broken)
	defer events.close()
	events.append(AgentStartEvent{})
	time.Sleep(50 * time.Millisecond)
	events.append(AgentEndEvent{})
	fresh := &recordingSink{}
	replay, complete, _ := events.bind(fresh, 0)
	if !complete || len(replay) != 2 {
		t.Fatalf("replay after a broken connection = %+v", replay)
	}
	events.append(AgentSettledEvent{})
	if got := fresh.waitFor(t, 1); !slices.Equal(got, []uint64{3}) {
		t.Fatalf("fresh connection got %v", got)
	}
}

func TestEventLogCloseDrainsAndStopsAccepting(t *testing.T) {
	sink := &recordingSink{}
	events := newEventLog("s", "t", "w", sink)
	for i := range 20 {
		events.append(TurnStartEvent{TurnIndex: i})
	}
	events.append(SessionEndEvent{Reason: "stopped"})
	events.close()
	seqs, types := sink.delivered()
	if len(seqs) != 21 || types[20] != "session_end" {
		t.Fatalf("close delivered %v %v", seqs, types)
	}
	events.append(AgentStartEvent{})
	if events.last() != 21 {
		t.Fatal("a closed log accepted an event")
	}
}

// The desktop and a phone watch one session: each receives every later
// event, and a connection that goes away leaves the other one served.
func TestEventLogDeliversToEveryBoundConnection(t *testing.T) {
	desktop := &recordingSink{}
	events := newEventLog("s", "t", "w", desktop)
	defer events.close()
	events.append(TurnStartEvent{TurnIndex: 0})
	desktop.waitFor(t, 1)

	phone := &recordingSink{}
	if replay, complete, _ := events.bind(phone, 0); !complete || len(replay) != 1 {
		t.Fatalf("phone replay = %v, complete %v", replay, complete)
	}
	events.append(TurnStartEvent{TurnIndex: 1})
	if got := desktop.waitFor(t, 2); !slices.Equal(got, seqRange(1, 2)) {
		t.Fatalf("desktop got %v", got)
	}
	if got := phone.waitFor(t, 1); !slices.Equal(got, []uint64{2}) {
		t.Fatalf("phone got %v", got)
	}

	phone.mu.Lock()
	phone.failing = true
	phone.mu.Unlock()
	events.append(TurnStartEvent{TurnIndex: 2})
	events.append(TurnStartEvent{TurnIndex: 3})
	if got := desktop.waitFor(t, 4); !slices.Equal(got, seqRange(1, 4)) {
		t.Fatalf("desktop after the phone left got %v", got)
	}
}
