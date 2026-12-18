package service

import "encoding/json"

// SessionEventEnvelope is the payload of an agent.session.event notification.
// Seq starts at 1 per session and increases by one per event.
type SessionEventEnvelope struct {
	SessionID   string       `json:"sessionId"`
	TabID       string       `json:"tabId"`
	WorkspaceID string       `json:"workspaceId"`
	Seq         uint64       `json:"seq"`
	Event       SessionEvent `json:"event"`
}

// SessionEvent is one session event. Each implementation encodes with its own
// "type", so an encoder cannot mislabel an event.
type SessionEvent interface{ SessionEventType() string }

type (
	AgentStartEvent   struct{}
	AgentEndEvent     struct{}
	AgentSettledEvent struct{}

	TurnStartEvent struct {
		TurnIndex int `json:"turnIndex"`
	}
	TurnEndEvent struct {
		TurnIndex int `json:"turnIndex"`
	}

	MessageStartEvent struct {
		Message SessionMessage `json:"message"`
	}
	// MessageDeltaEvent carries only the new fragment of one content block.
	// Kind is "text", "thinking" or "toolCall"; Phase is "start", "delta" or
	// "end". ToolCallID and ToolName are set on a toolCall block's start.
	MessageDeltaEvent struct {
		MessageID    string `json:"messageId"`
		ContentIndex int    `json:"contentIndex"`
		Kind         string `json:"kind"`
		Phase        string `json:"phase"`
		Delta        string `json:"delta,omitempty"`
		ToolCallID   string `json:"toolCallId,omitempty"`
		ToolName     string `json:"toolName,omitempty"`
	}
	// MessageEndEvent carries the final message; it supersedes the deltas.
	MessageEndEvent struct {
		Message SessionMessage `json:"message"`
	}

	ToolExecutionStartEvent struct {
		ToolCallID string          `json:"toolCallId"`
		ToolName   string          `json:"toolName"`
		Args       json.RawMessage `json:"args"`
	}
	ToolExecutionUpdateEvent struct {
		ToolCallID    string     `json:"toolCallId"`
		ToolName      string     `json:"toolName"`
		PartialResult ToolResult `json:"partialResult"`
	}
	ToolExecutionEndEvent struct {
		ToolCallID string     `json:"toolCallId"`
		ToolName   string     `json:"toolName"`
		Result     ToolResult `json:"result"`
		IsError    bool       `json:"isError"`
	}

	QueueUpdateEvent struct {
		Steering []string `json:"steering"`
		FollowUp []string `json:"followUp"`
	}

	// CompactionStartEvent's Reason is "manual", "threshold" or "overflow".
	CompactionStartEvent struct {
		Reason string `json:"reason"`
	}
	CompactionEndEvent struct {
		Reason       string            `json:"reason"`
		Result       *CompactionResult `json:"result,omitempty"`
		Aborted      bool              `json:"aborted,omitempty"`
		ErrorMessage string            `json:"errorMessage,omitempty"`
	}

	UIRequestEvent struct {
		Request UIRequest `json:"request"`
	}
	// UIRequestEndEvent's Outcome is "answered", "cancelled" or "expired".
	UIRequestEndEvent struct {
		RequestID string `json:"requestId"`
		Outcome   string `json:"outcome"`
	}
	// UINotifyEvent's Level is "info", "warning" or "error".
	UINotifyEvent struct {
		Message string `json:"message"`
		Level   string `json:"level"`
	}

	ModelChangedEvent struct {
		Model ModelInfo `json:"model"`
	}
	ThinkingLevelChangedEvent struct {
		Level string `json:"level"`
	}
	SessionInfoEvent struct {
		Name string `json:"name"`
	}
	// PermissionModeChangedEvent reports a Claude Code session's new
	// permission mode.
	PermissionModeChangedEvent struct {
		Mode string `json:"mode"`
	}
	// SessionEndEvent's Reason is "stopped", "crashed" or "host_error".
	SessionEndEvent struct {
		Reason       string `json:"reason"`
		ErrorMessage string `json:"errorMessage,omitempty"`
	}

	// SubagentStartedEvent is a run waiting for its turn (Status "queued")
	// or starting work ("running"); a queued run gets a second one when it
	// starts. ToolCallID is empty for a run the user started.
	SubagentStartedEvent struct {
		RunID          string `json:"runId"`
		ChildSessionID string `json:"childSessionId"`
		Role           string `json:"role"`
		Background     bool   `json:"background"`
		Status         string `json:"status"`
		Prompt         string `json:"prompt"`
		ToolCallID     string `json:"toolCallId,omitempty"`
	}
	// SubagentFinishedEvent's Status is "completed", "failed" or "cancelled";
	// Cause explains a cancellation.
	SubagentFinishedEvent struct {
		RunID          string `json:"runId"`
		ChildSessionID string `json:"childSessionId"`
		Role           string `json:"role"`
		Status         string `json:"status"`
		Cause          string `json:"cause,omitempty"`
		Usage          *Usage `json:"usage,omitempty"`
		Summary        string `json:"summary,omitempty"`
	}
	// BackgroundCommandEvent reports a background command's start, and again
	// its end.
	BackgroundCommandEvent struct {
		BackgroundCommand
	}
	// PromptSuggestionEvent offers what the user will likely say next, after
	// a turn ended. It is never part of the conversation; a newer turn makes
	// it out of date.
	PromptSuggestionEvent struct {
		Suggestion string `json:"suggestion"`
	}
)

func (AgentStartEvent) SessionEventType() string           { return "agent_start" }
func (AgentEndEvent) SessionEventType() string             { return "agent_end" }
func (AgentSettledEvent) SessionEventType() string         { return "agent_settled" }
func (TurnStartEvent) SessionEventType() string            { return "turn_start" }
func (TurnEndEvent) SessionEventType() string              { return "turn_end" }
func (MessageStartEvent) SessionEventType() string         { return "message_start" }
func (MessageDeltaEvent) SessionEventType() string         { return "message_delta" }
func (MessageEndEvent) SessionEventType() string           { return "message_end" }
func (ToolExecutionStartEvent) SessionEventType() string   { return "tool_execution_start" }
func (ToolExecutionUpdateEvent) SessionEventType() string  { return "tool_execution_update" }
func (ToolExecutionEndEvent) SessionEventType() string     { return "tool_execution_end" }
func (QueueUpdateEvent) SessionEventType() string          { return "queue_update" }
func (CompactionStartEvent) SessionEventType() string      { return "compaction_start" }
func (CompactionEndEvent) SessionEventType() string        { return "compaction_end" }
func (UIRequestEvent) SessionEventType() string            { return "ui_request" }
func (UIRequestEndEvent) SessionEventType() string         { return "ui_request_end" }
func (UINotifyEvent) SessionEventType() string             { return "ui_notify" }
func (ModelChangedEvent) SessionEventType() string         { return "model_changed" }
func (ThinkingLevelChangedEvent) SessionEventType() string { return "thinking_level_changed" }
func (SessionInfoEvent) SessionEventType() string          { return "session_info" }
func (PermissionModeChangedEvent) SessionEventType() string {
	return "permission_mode_changed"
}
func (SessionEndEvent) SessionEventType() string       { return "session_end" }
func (SubagentStartedEvent) SessionEventType() string  { return "subagent_started" }
func (SubagentFinishedEvent) SessionEventType() string { return "subagent_finished" }
func (BackgroundCommandEvent) SessionEventType() string {
	return "background_command"
}
func (PromptSuggestionEvent) SessionEventType() string { return "prompt_suggestion" }

// MarshalJSON writes the event with its "type" first.
func (e SessionEventEnvelope) MarshalJSON() ([]byte, error) {
	event, err := marshalEvent(e.Event)
	if err != nil {
		return nil, err
	}
	type plain struct {
		SessionID   string          `json:"sessionId"`
		TabID       string          `json:"tabId"`
		WorkspaceID string          `json:"workspaceId"`
		Seq         uint64          `json:"seq"`
		Event       json.RawMessage `json:"event"`
	}
	return json.Marshal(
		plain{SessionID: e.SessionID, TabID: e.TabID, WorkspaceID: e.WorkspaceID, Seq: e.Seq, Event: event},
	)
}

func marshalEvent(event SessionEvent) ([]byte, error) {
	return marshalTagged("type", event.SessionEventType(), event)
}
