package host

import (
	"encoding/json"
	"sync"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

// Event is one session event in the host's vocabulary. Streaming text,
// thinking and tool-call arguments arrive as MessageDelta fragments; the
// MessageEnd that follows carries the final message.
type Event interface{ isEvent() }

// DeltaPhase is where a MessageDelta sits in its content block.
type DeltaPhase string

const (
	PhaseStart DeltaPhase = "start"
	PhaseDelta DeltaPhase = "delta"
	PhaseEnd   DeltaPhase = "end"
)

// ToolResult is a tool's output.
type ToolResult struct {
	Content []Block
	Details any
}

type (
	EventAgentStart   struct{}
	EventAgentEnd     struct{}
	EventAgentSettled struct{ Aborted bool }
	EventTurnStart    struct{ TurnIndex int }
	EventTurnEnd      struct{ TurnIndex int }
	EventMessageStart struct{ Message Message }
	EventMessageDelta struct {
		MessageID            string
		ContentIndex         int
		Kind                 BlockKind
		Phase                DeltaPhase
		Delta                string
		ToolCallID, ToolName string
	}
	EventMessageEnd struct{ Message Message }
	EventToolStart  struct {
		ToolCallID, ToolName string
		Args                 json.RawMessage
	}
	EventToolUpdate struct {
		ToolCallID, ToolName string
		Partial              ToolResult
	}
	EventToolEnd struct {
		ToolCallID, ToolName string
		Result               ToolResult
		IsError              bool
	}
	EventQueue           struct{ Steering, FollowUp []string }
	EventCompactionStart struct{ Reason string }
	EventCompactionEnd   struct {
		Reason       string
		Result       *CompactionResult
		Aborted      bool
		ErrorMessage string
	}
	EventThinkingLevel struct{ Level string }
	EventSessionInfo   struct{ Name string }
)

func (EventAgentStart) isEvent()      {}
func (EventAgentEnd) isEvent()        {}
func (EventAgentSettled) isEvent()    {}
func (EventTurnStart) isEvent()       {}
func (EventTurnEnd) isEvent()         {}
func (EventMessageStart) isEvent()    {}
func (EventMessageDelta) isEvent()    {}
func (EventMessageEnd) isEvent()      {}
func (EventToolStart) isEvent()       {}
func (EventToolUpdate) isEvent()      {}
func (EventToolEnd) isEvent()         {}
func (EventQueue) isEvent()           {}
func (EventCompactionStart) isEvent() {}
func (EventCompactionEnd) isEvent()   {}
func (EventThinkingLevel) isEvent()   {}
func (EventSessionInfo) isEvent()     {}

// persistGrace is how long a MessageEnd waits for the SDK's next event before
// it is delivered on its own. The SDK persists a message right after its
// subscribers handle message_end, so the entry id is known by the next event;
// the grace covers a message that ends with nothing after it.
const persistGrace = 100 * time.Millisecond

// Subscribe delivers the session's events to listener in order: on the SDK's
// dispatching goroutine, or on a timer goroutine for a MessageEnd that had no
// event after it. listener must be quick, safe to call from either and must
// not call back into the session. A panic in listener is logged and
// swallowed. Events of a turn that Stop detached are dropped.
func (s *Session) Subscribe(listener func(Event)) (unsubscribe func()) {
	t := &translator{session: s, listener: listener}
	stop := s.inner.SubscribeFunc(func(event agent.AgentEvent) {
		if !s.detached.Load() {
			t.handle(event)
		}
	})
	return func() {
		stop()
		t.close()
	}
}

func deliver(sessionID string, listener func(Event), event Event) {
	defer func() {
		if value := recover(); value != nil {
			log.Error().Str("sessionId", sessionID).Interface("panic", value).Msg("ys session: event listener panicked")
		}
	}()
	listener(event)
}

// translator maps SDK events for one subscription. SDK messages start and end
// strictly one after another, so a delta or an end belongs to the message
// started last. A MessageEnd is held until the next SDK event (or
// persistGrace), when its transcript entry exists.
type translator struct {
	session  *Session
	listener func(Event)

	mu        sync.Mutex
	messageID string
	pending   *EventMessageEnd
	timer     *time.Timer
	closed    bool
}

func (t *translator) handle(event agent.AgentEvent) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.closed {
		return
	}
	t.flushLocked()
	for _, out := range t.translate(event) {
		if end, ok := out.(EventMessageEnd); ok {
			t.pending = &end
			t.timer = time.AfterFunc(persistGrace, t.flush)
			continue
		}
		deliver(t.session.id, t.listener, out)
	}
}

func (t *translator) flush() {
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.closed {
		t.flushLocked()
	}
}

// flushLocked delivers the held MessageEnd with its entry id.
func (t *translator) flushLocked() {
	if t.pending == nil {
		return
	}
	end := *t.pending
	t.pending = nil
	t.timer.Stop()
	end.Message.EntryID = t.session.lastMessageEntryID(end.Message.Role)
	deliver(t.session.id, t.listener, end)
}

// close delivers a held MessageEnd and stops further delivery.
func (t *translator) close() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.flushLocked()
	t.closed = true
}

func (t *translator) translate(event agent.AgentEvent) []Event {
	switch e := event.(type) {
	case agent.MessageStartEvent, agent.MessageUpdateEvent, agent.MessageEndEvent:
		return t.translateMessage(e)
	case agent.ToolExecutionStartEvent:
		return []Event{EventToolStart{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Args: e.Args}}
	case agent.ToolExecutionUpdateEvent:
		return []Event{EventToolUpdate{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Partial: toolResult(e.PartialResult)}}
	case agent.ToolExecutionEndEvent:
		return []Event{EventToolEnd{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Result: toolResult(e.Result), IsError: e.IsError}}
	default:
		return translateLifecycle(event)
	}
}

func translateLifecycle(event agent.AgentEvent) []Event {
	switch e := event.(type) {
	case agent.AgentStartEvent:
		return []Event{EventAgentStart{}}
	case agent.AgentEndEvent:
		return []Event{EventAgentEnd{}}
	case agent.AgentSettledEvent:
		return []Event{EventAgentSettled{Aborted: e.Aborted}}
	case agent.TurnStartEvent:
		return []Event{EventTurnStart{TurnIndex: e.TurnIndex}}
	case agent.TurnEndEvent:
		return []Event{EventTurnEnd{TurnIndex: e.TurnIndex}}
	case agent.QueueUpdateEvent:
		return []Event{EventQueue{Steering: nonNilStrings(e.Steering), FollowUp: nonNilStrings(e.FollowUp)}}
	case agent.CompactionStartEvent:
		return []Event{EventCompactionStart{Reason: e.Reason}}
	case agent.CompactionEndEvent:
		return []Event{compactionEnd(e)}
	case agent.ThinkingLevelChangedEvent:
		return []Event{EventThinkingLevel{Level: string(e.Level)}}
	case agent.SessionInfoChangedEvent:
		return []Event{EventSessionInfo{Name: e.Name}}
	default:
		return nil // retries, timings, bash output and other SDK-internal events
	}
}

func (t *translator) translateMessage(event agent.AgentEvent) []Event {
	switch e := event.(type) {
	case agent.MessageStartEvent:
		message, ok := convertMessage(e.Message)
		if !ok {
			return nil
		}
		t.messageID = uuid.NewString()
		message.MessageID = t.messageID
		return []Event{EventMessageStart{Message: message}}
	case agent.MessageUpdateEvent:
		if delta, ok := t.delta(e.AssistantMessageEvent); ok {
			return []Event{delta}
		}
	case agent.MessageEndEvent:
		message, ok := convertMessage(e.Message)
		if !ok {
			return nil
		}
		message.MessageID = t.messageID
		return []Event{EventMessageEnd{Message: message}} // the entry id is set when it is delivered
	}
	return nil
}

// delta maps a provider streaming event to a fragment of one content block.
func (t *translator) delta(event ai.AssistantMessageEvent) (EventMessageDelta, bool) {
	d := EventMessageDelta{MessageID: t.messageID}
	switch e := event.(type) {
	case ai.TextStartEvent:
		d.Kind, d.Phase, d.ContentIndex = BlockText, PhaseStart, e.ContentIndex
	case ai.TextDeltaEvent:
		d.Kind, d.Phase, d.ContentIndex, d.Delta = BlockText, PhaseDelta, e.ContentIndex, e.Delta
	case ai.TextEndEvent:
		d.Kind, d.Phase, d.ContentIndex = BlockText, PhaseEnd, e.ContentIndex
	case ai.ThinkingStartEvent:
		d.Kind, d.Phase, d.ContentIndex = BlockThinking, PhaseStart, e.ContentIndex
	case ai.ThinkingDeltaEvent:
		d.Kind, d.Phase, d.ContentIndex, d.Delta = BlockThinking, PhaseDelta, e.ContentIndex, e.Delta
	case ai.ThinkingEndEvent:
		d.Kind, d.Phase, d.ContentIndex = BlockThinking, PhaseEnd, e.ContentIndex
	case ai.ToolCallStartEvent:
		d.Kind, d.Phase, d.ContentIndex = BlockToolCall, PhaseStart, e.ContentIndex
		d.ToolCallID, d.ToolName = toolCallAt(e.Partial, e.ContentIndex)
	case ai.ToolCallDeltaEvent:
		d.Kind, d.Phase, d.ContentIndex, d.Delta = BlockToolCall, PhaseDelta, e.ContentIndex, e.Delta
	case ai.ToolCallEndEvent:
		d.Kind, d.Phase, d.ContentIndex, d.ToolCallID, d.ToolName = BlockToolCall, PhaseEnd, e.ContentIndex, e.ToolCall.ID, e.ToolCall.Name
	default:
		return EventMessageDelta{}, false
	}
	return d, true
}

func toolCallAt(partial *ai.AssistantMessage, index int) (string, string) {
	if partial == nil || index < 0 || index >= len(partial.Content) {
		return "", ""
	}
	if call, ok := partial.Content[index].(ai.ToolCall); ok {
		return call.ID, call.Name
	}
	return "", ""
}

func toolResult(result agent.AgentToolResult) ToolResult {
	return ToolResult{Content: resultBlocks(result.Content), Details: result.Details}
}

func compactionEnd(e agent.CompactionEndEvent) EventCompactionEnd {
	out := EventCompactionEnd{Reason: e.Reason, Aborted: e.Aborted, ErrorMessage: e.ErrorMessage}
	if e.HasResult {
		out.Result = &CompactionResult{Summary: e.Summary, FirstKeptEntryID: e.FirstKeptEntryID, TokensBefore: e.TokensBefore}
	}
	return out
}

// lastMessageEntryID returns the id of the newest transcript entry when it is
// the message just ended: a message entry of the same role, or the
// custom_message or compaction entry that custom and compaction-summary
// messages are stored as. Called once the SDK persisted the message; a
// message that is not persisted gets "".
func (s *Session) lastMessageEntryID(role Role) string {
	refs := s.inner.SessionManager().BranchRefs()
	for i := len(refs) - 1; i >= 0; i-- {
		ref := refs[i]
		if !transcriptEntryTypes[ref.Type] {
			continue
		}
		matches := (ref.Type == "message" && ref.Role == string(role)) ||
			(ref.Type == "custom_message" && role == RoleCustom) ||
			(ref.Type == "compaction" && role == RoleCompactionSummary)
		if matches {
			return ref.ID
		}
		return ""
	}
	return ""
}
