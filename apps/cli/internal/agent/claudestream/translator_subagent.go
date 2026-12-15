package claudestream

import (
	"encoding/json"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Subagent is one Agent tool run (a Claude Code background task). Its id is
// the CLI's agent id, which names its transcript.
type Subagent struct {
	ID         string
	ToolCallID string
	// Role is the sub-agent type, such as "general-purpose".
	Role        string
	Description string
	Prompt      string
	// Status is "running", "completed", "failed" or "cancelled".
	Status      string
	Summary     string
	TotalTokens int
	// StartedAt and FinishedAt are Unix milliseconds; FinishedAt is 0 while it runs.
	StartedAt, FinishedAt int64
}

// ChildEvent is an event of a sub-agent's own stream.
type ChildEvent struct {
	ChildID string
	Event   conversation.Event
}

// subagents tracks the sub-agents a session's process ran.
type subagents struct {
	runs map[string]*Subagent
	// byTool maps an Agent tool call to its sub-agent.
	byTool map[string]string
	// children translate each sub-agent's own stream.
	children map[string]*Translator
	// pending holds child events until the session takes them.
	pending []ChildEvent
	// background counts the CLI's background tasks of any kind.
	background int
}

func newSubagents() subagents {
	return subagents{runs: map[string]*Subagent{}, byTool: map[string]string{}, children: map[string]*Translator{}}
}

// Subagents returns the sub-agents this translator saw.
func (t *Translator) Subagents() []Subagent {
	out := make([]Subagent, 0, len(t.subs.runs))
	for _, run := range t.subs.runs {
		out = append(out, *run)
	}
	return out
}

// ChildRunning says a sub-agent's stream has a run open.
func (t *Translator) ChildRunning(id string) bool {
	child, ok := t.subs.children[id]
	return ok && child.running
}

// TakeChildEvents returns the sub-agents' events since the last call.
func (t *Translator) TakeChildEvents() []ChildEvent {
	out := t.subs.pending
	t.subs.pending = nil
	return out
}

// handleChild translates a line of a sub-agent's stream with that
// sub-agent's own translator.
func (t *Translator) handleChild(raw []byte, l line) {
	id := l.AgentID
	if id == "" {
		id = t.subs.byTool[*l.ParentToolUseID]
	}
	if id == "" {
		return
	}
	child, ok := t.subs.children[id]
	if !ok {
		child = NewTranslator()
		child.isChild = true
		t.subs.children[id] = child
	}
	for _, event := range child.Handle(raw) {
		t.subs.pending = append(t.subs.pending, ChildEvent{ChildID: id, Event: event})
	}
}

func (t *Translator) taskStarted(l line) []conversation.Event {
	if l.TaskType == "local_bash" {
		return t.commandStarted(l)
	}
	if l.TaskType != "local_agent" || l.TaskID == "" {
		return nil
	}
	run := &Subagent{
		ID: l.TaskID, ToolCallID: l.ToolUseID, Role: l.SubagentType, Description: l.Description, Prompt: l.Prompt,
		Status: "running", StartedAt: time.Now().UnixMilli(),
	}
	t.subs.runs[run.ID] = run
	if run.ToolCallID != "" {
		t.subs.byTool[run.ToolCallID] = run.ID
	}
	return []conversation.Event{conversation.EventSubagentStarted{
		RunID: run.ID, ChildSessionID: run.ID, Role: run.Role, Prompt: run.Prompt, ToolCallID: run.ToolCallID,
		Background: l.IsBackgrounded,
	}}
}

// taskNotification ends a background command or a sub-agent, and settles
// the sub-agent's child stream.
func (t *Translator) taskNotification(l line) []conversation.Event {
	if out, ok := t.commandEnded(l); ok {
		return out
	}
	run, ok := t.subs.runs[l.TaskID]
	if !ok {
		return nil
	}
	run.Status = taskStatus(l.Status)
	run.Summary, run.FinishedAt = l.Summary, time.Now().UnixMilli()
	if l.Usage != nil {
		run.TotalTokens = l.Usage.TotalTokens
	}
	if child, ok := t.subs.children[run.ID]; ok && child.running {
		settle, _ := json.Marshal(map[string]any{"type": "result", "subtype": "success"})
		for _, event := range child.Handle(settle) {
			t.subs.pending = append(t.subs.pending, ChildEvent{ChildID: run.ID, Event: event})
		}
	}
	return []conversation.Event{conversation.EventSubagentFinished{
		RunID: run.ID, ChildSessionID: run.ID, Role: run.Role, Status: run.Status, Summary: run.Summary,
		TotalTokens: run.TotalTokens,
	}}
}

// taskStatus maps a task's final status to a sub-agent run's.
func taskStatus(status *string) string {
	if status == nil {
		return "completed"
	}
	switch *status {
	case "completed", "failed":
		return *status
	case "killed", "stopped", "cancelled":
		return "cancelled"
	}
	return "failed"
}
