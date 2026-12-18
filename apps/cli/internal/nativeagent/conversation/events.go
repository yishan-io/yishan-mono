package conversation

import (
	"encoding/json"
	"sync"
	"time"

	"github.com/Pi-in-Go/PiG/agent"
	"github.com/Pi-in-Go/PiG/ai"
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
	// EventPermissionMode reports a Claude Code session's new permission mode.
	EventPermissionMode struct{ Mode string }
	// EventSubagentStarted and EventSubagentFinished report a sub-agent the
	// agent started on its own, such as a Claude Code Agent tool run.
	EventSubagentStarted struct {
		RunID, ChildSessionID, Role, Prompt, ToolCallID string
		Background                                      bool
	}
	EventSubagentFinished struct {
		// Status is "completed", "failed" or "cancelled".
		RunID, ChildSessionID, Role, Status, Summary string
		TotalTokens                                  int
	}
	// EventBackgroundCommand reports a shell command the agent runs in the
	// background, such as a Claude Code Bash call with run_in_background: its
	// start, and again its end. Status is "running", "completed", "failed" or
	// "stopped".
	EventBackgroundCommand struct {
		TaskID, ToolCallID, Description, Status, Summary string
	}
	// EventPromptSuggestion is what the user will likely say next, offered
	// after a turn ended. It is never part of the conversation.
	EventPromptSuggestion struct{ Text string }
)

func (EventAgentStart) isEvent()        {}
func (EventAgentEnd) isEvent()          {}
func (EventAgentSettled) isEvent()      {}
func (EventTurnStart) isEvent()         {}
func (EventTurnEnd) isEvent()           {}
func (EventMessageStart) isEvent()      {}
func (EventMessageDelta) isEvent()      {}
func (EventMessageEnd) isEvent()        {}
func (EventToolStart) isEvent()         {}
func (EventToolUpdate) isEvent()        {}
func (EventToolEnd) isEvent()           {}
func (EventQueue) isEvent()             {}
func (EventCompactionStart) isEvent()   {}
func (EventCompactionEnd) isEvent()     {}
func (EventThinkingLevel) isEvent()     {}
func (EventSessionInfo) isEvent()       {}
func (EventPermissionMode) isEvent()    {}
func (EventSubagentStarted) isEvent()   {}
func (EventSubagentFinished) isEvent()  {}
func (EventBackgroundCommand) isEvent() {}
func (EventPromptSuggestion) isEvent()  {}

// persistGrace is how long a MessageEnd waits for the SDK's next event before
// it is delivered on its own. The SDK persists a message right after its
// subscribers handle message_end, so the entry id is known by the next event;
// the grace covers a message that ends with nothing after it.
const persistGrace = 100 * time.Millisecond

// NewTranslator maps one subscription's SDK events and delivers them to
// listener. entryID returns the transcript entry id of the message that just
// ended, once the SDK persisted it.
func NewTranslator(sessionID string, listener func(Event), entryID func(Role) string) *Translator {
	return &Translator{sessionID: sessionID, listener: listener, entryID: entryID}
}

func deliver(sessionID string, listener func(Event), event Event) {
	defer func() {
		if value := recover(); value != nil {
			log.Error().Str("sessionId", sessionID).Interface("panic", value).Msg("ys session: event listener panicked")
		}
	}()
	listener(event)
}

// Translator maps SDK events for one subscription. SDK messages start and end
// strictly one after another, so a delta or an end belongs to the message
// started last. A MessageEnd is held until the next SDK event (or
// persistGrace), when its transcript entry exists.
type Translator struct {
	sessionID string
	listener  func(Event)
	// entryID returns the transcript entry id of the message just ended.
	entryID func(Role) string

	mu        sync.Mutex
	messageID string
	pending   *EventMessageEnd
	timer     *time.Timer
	closed    bool
}

func (t *Translator) Handle(event agent.AgentEvent) {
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
		deliver(t.sessionID, t.listener, out)
	}
}

func (t *Translator) flush() {
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.closed {
		t.flushLocked()
	}
}

// flushLocked delivers the held MessageEnd with its entry id.
func (t *Translator) flushLocked() {
	if t.pending == nil {
		return
	}
	end := *t.pending
	t.pending = nil
	t.timer.Stop()
	end.Message.EntryID = t.entryID(end.Message.Role)
	deliver(t.sessionID, t.listener, end)
}

// Close delivers a held MessageEnd and stops further delivery.
func (t *Translator) Close() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.flushLocked()
	t.closed = true
}

func (t *Translator) translate(event agent.AgentEvent) []Event {
	switch e := event.(type) {
	case agent.MessageStartEvent, agent.MessageUpdateEvent, agent.MessageEndEvent:
		return t.translateMessage(e)
	case agent.ToolExecutionStartEvent:
		return []Event{EventToolStart{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Args: e.Args}}
	case agent.ToolExecutionUpdateEvent:
		return []Event{
			EventToolUpdate{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Partial: toolResult(e.PartialResult)},
		}
	case agent.ToolExecutionEndEvent:
		return []Event{
			EventToolEnd{
				ToolCallID: e.ToolCallID,
				ToolName:   e.ToolName,
				Result:     toolResult(e.Result),
				IsError:    e.IsError,
			},
		}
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

func (t *Translator) translateMessage(event agent.AgentEvent) []Event {
	switch e := event.(type) {
	case agent.MessageStartEvent:
		message, ok := ConvertMessage(e.Message)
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
		message, ok := ConvertMessage(e.Message)
		if !ok {
			return nil
		}
		message.MessageID = t.messageID
		return []Event{EventMessageEnd{Message: message}} // the entry id is set when it is delivered
	}
	return nil
}

// delta maps a provider streaming event to a fragment of one content block.
func (t *Translator) delta(event ai.AssistantMessageEvent) (EventMessageDelta, bool) {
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
		d.Kind, d.Phase, d.ContentIndex = BlockToolCall, PhaseEnd, e.ContentIndex
		d.ToolCallID, d.ToolName = e.ToolCall.ID, e.ToolCall.Name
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
		out.Result = &CompactionResult{
			Summary:          e.Summary,
			FirstKeptEntryID: e.FirstKeptEntryID,
			TokensBefore:     e.TokensBefore,
		}
	}
	return out
}

// nonNilStrings keeps an empty queue an empty list rather than null.
func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}
