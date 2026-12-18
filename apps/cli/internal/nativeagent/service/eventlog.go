package service

import (
	"encoding/json"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/rpc"
)

const (
	// maxBufferedEvents and maxBufferedBytes bound the events a session keeps
	// for attach to replay; the oldest are dropped first.
	maxBufferedEvents = 2000
	maxBufferedBytes  = 4 << 20
	// closeDrainTimeout bounds how long closing waits for queued events to
	// reach the connection.
	closeDrainTimeout = 5 * time.Second
)

// eventSink receives session event notifications; *rpc.Connection is one.
type eventSink interface {
	Notify(method string, params any) error
}

// sinkOf returns connection as a sink, or nil for no connection (a nil
// *rpc.Connection must not become a non-nil interface).
func sinkOf(connection *rpc.Connection) eventSink {
	if connection == nil {
		return nil
	}
	return connection
}

type loggedEvent struct {
	envelope SessionEventEnvelope
	raw      json.RawMessage
}

// eventLog numbers one session's events, keeps the recent ones for attach to
// replay, and delivers them in order to every bound connection (the desktop
// and phones can watch one session) from a goroutine of its own, so the agent
// never waits on the network.
type eventLog struct {
	mu          sync.Mutex
	sessionID   string
	tabID       string
	workspaceID string
	lastSeq     uint64
	events      []loggedEvent // oldest first
	bytes       int
	// sinks are the bound connections, each with the next seq it should receive.
	sinks map[eventSink]uint64
	// observers see every event after it is stored; they are set before the
	// session starts and run on the appending goroutine.
	observers []func(SessionEventEnvelope)
	// observing keeps the observers in seq order when two goroutines append.
	observing sync.Mutex
	closed    bool

	wake chan struct{}
	done chan struct{} // closed when the dispatcher exits
}

func newEventLog(sessionID, tabID, workspaceID string, sink eventSink) *eventLog {
	l := &eventLog{sessionID: sessionID, tabID: tabID, workspaceID: workspaceID, sinks: map[eventSink]uint64{},
		wake: make(chan struct{}, 1), done: make(chan struct{})}
	if sink != nil {
		l.sinks[sink] = 1
	}
	go l.dispatch()
	return l
}

// append numbers and stores event and wakes the dispatcher. It is called on
// the agent's event goroutine and only encodes and stores.
func (l *eventLog) append(event SessionEvent) {
	if event == nil {
		return
	}
	l.mu.Lock()
	if l.closed {
		l.mu.Unlock()
		return
	}
	envelope := SessionEventEnvelope{
		SessionID:   l.sessionID,
		TabID:       l.tabID,
		WorkspaceID: l.workspaceID,
		Seq:         l.lastSeq + 1,
		Event:       event,
	}
	raw, err := json.Marshal(envelope)
	if err != nil {
		l.mu.Unlock()
		log.Error().
			Err(err).
			Str("sessionId", l.sessionID).
			Str("event", event.SessionEventType()).
			Msg("ys session: event does not encode; dropped")
		return
	}
	l.lastSeq++
	l.events = append(l.events, loggedEvent{envelope: envelope, raw: raw})
	l.bytes += len(raw)
	for len(l.events) > 1 && (len(l.events) > maxBufferedEvents || l.bytes > maxBufferedBytes) {
		l.bytes -= len(l.events[0].raw)
		l.events = l.events[1:]
	}
	l.observing.Lock() // taken before mu is released, so seq order holds
	l.mu.Unlock()
	l.signal()
	defer l.observing.Unlock()
	for _, observe := range l.observers {
		observe(envelope)
	}
}

// observe adds an observer; call it before the session can emit events.
func (l *eventLog) observe(observer func(SessionEventEnvelope)) {
	l.observers = append(l.observers, observer)
}

func (l *eventLog) signal() {
	select {
	case l.wake <- struct{}{}:
	default:
	}
}

// bind adds sink to the receivers of every event after the current last one
// (a sink already bound starts over from there) and returns the buffered
// events after afterSeq. A nil sink releases every receiver. complete is false when some of
// them were already dropped; the client then resyncs from the transcript.
func (l *eventLog) bind(sink eventSink, afterSeq uint64) (replay []SessionEventEnvelope, complete bool, last uint64) {
	l.mu.Lock()
	defer l.mu.Unlock()
	last = l.lastSeq
	afterSeq = min(afterSeq, last)
	oldest := last + 1
	if len(l.events) > 0 {
		oldest = l.events[0].envelope.Seq
	}
	if complete = afterSeq+1 >= oldest; complete {
		replay = []SessionEventEnvelope{}
		for _, event := range l.events {
			if event.envelope.Seq > afterSeq {
				replay = append(replay, event.envelope)
			}
		}
	}
	if sink == nil {
		clear(l.sinks)
	} else {
		l.sinks[sink] = last + 1
	}
	return replay, complete, last
}

// setOwner changes the tab and workspace stamped on later events.
func (l *eventLog) setOwner(tabID, workspaceID string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if tabID != "" {
		l.tabID = tabID
	}
	if workspaceID != "" {
		l.workspaceID = workspaceID
	}
}

// watched reports whether a client receives the events.
func (l *eventLog) watched() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.sinks) > 0
}

func (l *eventLog) last() uint64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.lastSeq
}

// dispatch delivers events in seq order until the log is closed and drained.
func (l *eventLog) dispatch() {
	defer close(l.done)
	for {
		deliveries, closed := l.takeBatches()
		for _, delivery := range deliveries {
			l.deliver(delivery)
		}
		if len(deliveries) > 0 {
			continue
		}
		if closed {
			return
		}
		<-l.wake
	}
}

// delivery is the events one sink has not received yet.
type delivery struct {
	sink   eventSink
	events []loggedEvent
}

func (l *eventLog) deliver(delivery delivery) {
	for _, event := range delivery.events {
		params := map[string]any{"topic": AgentSessionEventTopic, "payload": event.raw}
		if err := delivery.sink.Notify(rpc.MethodFrontendEventsStream, params); err != nil {
			l.dropSink(delivery.sink) // the connection is gone; events wait for its next attach
			return
		}
	}
}

// takeBatches returns, for each sink with events it has not received, those
// events, and marks them as sent.
func (l *eventLog) takeBatches() ([]delivery, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	var deliveries []delivery
	for sink, nextSeq := range l.sinks {
		var batch []loggedEvent
		for _, event := range l.events {
			if event.envelope.Seq >= nextSeq {
				batch = append(batch, event)
			}
		}
		if len(batch) > 0 {
			deliveries = append(deliveries, delivery{sink: sink, events: batch})
		}
		l.sinks[sink] = l.lastSeq + 1
	}
	return deliveries, l.closed
}

func (l *eventLog) dropSink(sink eventSink) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.sinks, sink)
}

// close stops accepting events and waits, bounded, for the queued ones to be
// delivered.
func (l *eventLog) close() {
	l.mu.Lock()
	l.closed = true
	l.mu.Unlock()
	l.signal()
	select {
	case <-l.done:
	case <-time.After(closeDrainTimeout):
		log.Warn().Str("sessionId", l.sessionID).Msg("ys session: events still undelivered at close")
	}
}
