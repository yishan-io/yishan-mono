package claudestream

import (
	"encoding/json"
	"strings"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Translator maps Claude Code's stream-json output to agent session events,
// following .my-context/design/claude-mode-b.md section 3. It is not safe for
// concurrent use; the session feeds it from its stdout reader.
//
// Claude writes one `assistant` line per content block, all with the same
// message id, and finishes the message with stream_event message_stop. Tool
// results can arrive before message_stop, so they are held until the
// assistant message they answer has ended.
type Translator struct {
	running   bool
	turnIndex int
	// aborting is set by MarkAborting: the running turn's last message stops
	// as aborted, and the settle reports it.
	aborting bool
	// toolNames maps a tool_use id to its tool's name, for its result.
	toolNames map[string]string

	message *pendingMessage
	held    []conversation.Event
	compact compaction
	subs    subagents
	// commands are the shell commands the CLI ran in the background, by task id.
	commands map[string]*BackgroundCommand
	// isChild marks a sub-agent's translator, which takes its own lines.
	isChild bool

	// Model is the model of the latest turn.
	Model string
	// ContextWindows are the context sizes results reported, by resolved model id.
	ContextWindows map[string]int
	// Stats counts what this translator saw.
	Stats Stats
	// processCost is the cost the current process reported so far: a
	// result's total_cost_usd counts from its process's start.
	processCost float64
}

// Stats are a session's counts since it opened; turns from before (in the
// transcript) are not counted.
type Stats struct {
	UserMessages, AssistantMessages, ToolCalls int
	Usage                                      conversation.Usage
	// ContextTokens is the context the latest message used; nil before one.
	ContextTokens *int
}

// ProcessRestarted resets the per-process cost baseline.
func (t *Translator) ProcessRestarted() { t.processCost = 0 }

// pendingMessage is the assistant message being streamed.
type pendingMessage struct {
	id         string
	started    int64
	model      string
	usage      *conversation.Usage
	stopReason string
	content    []conversation.Block
	// kinds is each streamed content block's kind, by index.
	kinds map[int]conversation.BlockKind
}

// NewTranslator creates a translator for one session.
func NewTranslator() *Translator {
	return &Translator{
		toolNames: map[string]string{}, ContextWindows: map[string]int{}, subs: newSubagents(),
		commands: map[string]*BackgroundCommand{},
	}
}

// Running says a turn is in progress.
func (t *Translator) Running() bool { return t.running }

// MarkAborting records that the host interrupted the running turn.
func (t *Translator) MarkAborting() {
	if t.running {
		t.aborting = true
	}
}

// Handle maps one stdout line. A sub-agent's lines go to its own translator
// (see TakeChildEvents); lines it does not translate (control traffic, rate
// limits) map to nothing.
func (t *Translator) Handle(raw []byte) []conversation.Event {
	var l line
	if err := json.Unmarshal(raw, &l); err != nil {
		return nil
	}
	if l.isSubagent() && !t.isChild {
		t.handleChild(raw, l)
		return nil
	}
	switch l.Type {
	case "system":
		return t.handleSystem(l)
	case "stream_event":
		if l.Event != nil {
			return t.handleStreamEvent(*l.Event)
		}
	case "assistant":
		return t.handleAssistant(l)
	case "user":
		return t.handleUser(l)
	case "result":
		return t.handleResult(l)
	case "prompt_suggestion":
		return t.handleSuggestion(l)
	}
	return nil
}

// handleSuggestion offers what the user will likely say next. One that comes
// after the next turn started is out of date and dropped.
func (t *Translator) handleSuggestion(l line) []conversation.Event {
	text := strings.TrimSpace(l.Suggestion)
	if t.running || text == "" {
		return nil
	}
	return []conversation.Event{conversation.EventPromptSuggestion{Text: text}}
}

func (t *Translator) handleSystem(l line) []conversation.Event {
	switch l.Subtype {
	case "init":
		if l.Model != "" {
			t.Model = l.Model
		}
		if t.compact.manual {
			return nil // the turn of /compact is not a run
		}
		return t.startRun()
	case "status":
		return t.handleStatus(l)
	case "compact_boundary":
		return t.compactionBoundary(l)
	case "task_started":
		return t.taskStarted(l)
	case "task_notification":
		return t.taskNotification(l)
	case "background_tasks_changed":
		t.subs.background = len(l.Tasks)
	}
	return nil
}

// startRun opens a run unless one is open; the CLI can start a turn on its own.
func (t *Translator) startRun() []conversation.Event {
	if t.running {
		return nil
	}
	t.running = true
	return []conversation.Event{conversation.EventAgentStart{}, conversation.EventTurnStart{TurnIndex: t.turnIndex}}
}

func (t *Translator) handleStreamEvent(event streamEvent) []conversation.Event {
	switch event.Type {
	case "message_start":
		return t.messageStart(event)
	case "content_block_start":
		return t.blockStart(event)
	case "content_block_delta":
		return t.blockDelta(event)
	case "content_block_stop":
		if t.message == nil || t.message.kinds[event.Index] == "" {
			return nil
		}
		return []conversation.Event{t.delta(event.Index, t.message.kinds[event.Index], conversation.PhaseEnd, "")}
	case "message_delta":
		t.messageDelta(event)
	case "message_stop":
		return t.messageEnd()
	}
	return nil
}

func (t *Translator) messageStart(event streamEvent) []conversation.Event {
	if event.Message == nil {
		return nil
	}
	out := t.startRun()
	out = append(out, t.messageEnd()...) // a message that never stopped
	t.message = &pendingMessage{
		id: event.Message.ID, started: time.Now().UnixMilli(),
		model: event.Message.Model, usage: toUsage(event.Message.Usage), kinds: map[int]conversation.BlockKind{},
	}
	if t.message.model != "" {
		t.Model = t.message.model
	}
	return append(out, conversation.EventMessageStart{Message: t.message.snapshot()})
}

func (t *Translator) blockStart(event streamEvent) []conversation.Event {
	if t.message == nil || event.ContentBlock == nil {
		return nil
	}
	block := event.ContentBlock
	var kind conversation.BlockKind
	switch block.Type {
	case "text":
		kind = conversation.BlockText
	case "thinking", "redacted_thinking":
		kind = conversation.BlockThinking
	case "tool_use":
		kind = conversation.BlockToolCall
		t.toolNames[block.ID] = block.Name
	default:
		return nil
	}
	t.message.kinds[event.Index] = kind
	start := t.delta(event.Index, kind, conversation.PhaseStart, "")
	if kind == conversation.BlockToolCall {
		start.ToolCallID, start.ToolName = block.ID, block.Name
	}
	return []conversation.Event{start}
}

func (t *Translator) blockDelta(event streamEvent) []conversation.Event {
	if t.message == nil {
		return nil
	}
	var d blockDelta
	if json.Unmarshal(event.Delta, &d) != nil {
		return nil
	}
	switch d.Type {
	case "text_delta":
		return []conversation.Event{t.delta(event.Index, conversation.BlockText, conversation.PhaseDelta, d.Text)}
	case "thinking_delta":
		return []conversation.Event{
			t.delta(event.Index, conversation.BlockThinking, conversation.PhaseDelta, d.Thinking),
		}
	case "input_json_delta":
		if d.PartialJSON == "" {
			return nil
		}
		return []conversation.Event{
			t.delta(event.Index, conversation.BlockToolCall, conversation.PhaseDelta, d.PartialJSON),
		}
	}
	return nil // signature_delta and others
}

func (t *Translator) delta(
	index int, kind conversation.BlockKind, phase conversation.DeltaPhase, text string,
) conversation.EventMessageDelta {
	return conversation.EventMessageDelta{
		MessageID: t.message.id, ContentIndex: index, Kind: kind, Phase: phase, Delta: text,
	}
}

func (t *Translator) messageDelta(event streamEvent) {
	if t.message == nil {
		return
	}
	var d blockDelta
	if json.Unmarshal(event.Delta, &d) == nil && d.StopReason != "" {
		t.message.stopReason = d.StopReason
	}
	if event.Usage != nil {
		t.message.usage = toUsage(event.Usage)
	}
}

// handleAssistant collects one complete content block of the streaming
// message. A tool_use block starts its tool's execution.
func (t *Translator) handleAssistant(l line) []conversation.Event {
	if l.Message == nil {
		return nil
	}
	if t.message == nil || t.message.id != l.Message.ID {
		// No stream events for it: start it here so it is not lost.
		out := t.messageStart(streamEvent{Message: l.Message})
		return append(out, t.collect(l.Message)...)
	}
	return t.collect(l.Message)
}

func (t *Translator) collect(message *apiMessage) []conversation.Event {
	var out []conversation.Event
	for _, block := range blocks(message.Content) {
		mapped, ok := toBlock(block)
		if !ok {
			continue
		}
		t.message.content = append(t.message.content, mapped)
		if block.Type == "tool_use" {
			t.toolNames[block.ID] = block.Name
			t.Stats.ToolCalls++
			out = append(out, conversation.EventToolStart{
				ToolCallID: block.ID, ToolName: block.Name, Args: objectOrEmpty(block.Input),
			})
		}
	}
	return out
}

// handleUser maps tool results; the CLI's other user lines (the interrupt
// marker, local command output) are not shown.
func (t *Translator) handleUser(l line) []conversation.Event {
	if l.Message == nil {
		return nil
	}
	if summary, ok := t.compactionSummary(l); ok {
		return summary
	}
	var out []conversation.Event
	for _, block := range blocks(l.Message.Content) {
		if block.Type != "tool_result" {
			continue
		}
		message := toolResultMessage(block, t.toolNames[block.ToolUseID], l.ToolUseResult)
		message.MessageID, message.EntryID, message.Timestamp = l.UUID, l.UUID, parseTimestamp(l.Timestamp)
		out = append(out,
			conversation.EventToolEnd{
				ToolCallID: block.ToolUseID, ToolName: message.ToolName,
				Result:  conversation.ToolResult{Content: message.Content, Details: message.Details},
				IsError: block.IsError,
			},
			conversation.EventMessageStart{Message: message},
			conversation.EventMessageEnd{Message: message},
		)
	}
	if t.message != nil {
		t.held = append(t.held, out...)
		return nil
	}
	return out
}

// messageEnd ends the streaming message, then delivers what waited for it.
func (t *Translator) messageEnd() []conversation.Event {
	if t.message == nil {
		return nil
	}
	message := t.message.snapshot()
	message.StopReason = toStopReason(t.message.stopReason)
	t.countMessage(message)
	if t.aborting && t.message.stopReason == "" {
		message.StopReason = "aborted"
	}
	t.message = nil
	out := append([]conversation.Event{conversation.EventMessageEnd{Message: message}}, t.held...)
	t.held = nil
	return out
}

// handleResult ends the turn and settles the run.
func (t *Translator) handleResult(l line) []conversation.Event {
	if t.compact.manual && !t.running {
		return t.finishCompaction(l)
	}
	out := t.messageEnd()
	if !t.running {
		out = append(out, t.startRun()...)
	}
	t.countResult(l)
	aborted := t.aborting || l.TerminalReason == "aborted_streaming"
	if l.IsError && !aborted {
		out = append(out, errorMessage(l))
	}
	out = append(out,
		conversation.EventTurnEnd{TurnIndex: t.turnIndex},
		conversation.EventAgentEnd{},
		conversation.EventAgentSettled{Aborted: aborted},
	)
	t.running, t.aborting = false, false
	t.turnIndex++
	return out
}

// errorMessage is an assistant message carrying a failed turn's error.
func errorMessage(l line) conversation.Event {
	text := errorText(l)
	return conversation.EventMessageEnd{Message: conversation.Message{
		Role: conversation.RoleAssistant, MessageID: l.UUID, Provider: Provider,
		StopReason: "error", ErrorMessage: text,
	}}
}

// errorText is a failed result's error.
func errorText(l line) string {
	text := strings.Join(l.Errors, "\n")
	if text == "" && l.Result != nil {
		text = *l.Result
	}
	if text == "" {
		text = "Claude Code ended the turn with an error (" + l.Subtype + ")"
	}
	return text
}

func (m *pendingMessage) snapshot() conversation.Message {
	return conversation.Message{
		Role: conversation.RoleAssistant, MessageID: m.id, Timestamp: m.started, Provider: Provider, Model: m.model,
		Usage: m.usage, Content: append([]conversation.Block(nil), m.content...),
	}
}

func (t *Translator) countMessage(message conversation.Message) {
	t.Stats.AssistantMessages++
	if u := message.Usage; u != nil {
		context := u.Input + u.CacheRead + u.CacheWrite + u.Output
		t.Stats.ContextTokens = &context
	}
}

// countResult adds a turn's usage and cost, and keeps the context sizes it reports.
func (t *Translator) countResult(l line) {
	for model, used := range l.ModelUsage {
		if used.ContextWindow > 0 {
			t.ContextWindows[model] = used.ContextWindow
		}
	}
	if u := toUsage(l.Usage); u != nil {
		total := &t.Stats.Usage
		total.Input += u.Input
		total.Output += u.Output
		total.CacheRead += u.CacheRead
		total.CacheWrite += u.CacheWrite
		total.TotalTokens += u.TotalTokens
	}
	if l.TotalCostUSD > t.processCost {
		t.Stats.Usage.CostUSD += l.TotalCostUSD - t.processCost
		t.processCost = l.TotalCostUSD
	}
}
