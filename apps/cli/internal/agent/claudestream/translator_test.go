package claudestream

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// translate feeds a fixture's received lines to a translator. When
// abortBeforeInterrupt is set, the translator is told about the interrupt as
// the host sends it.
func translate(t *testing.T, name string) []conversation.Event {
	t.Helper()
	f := loadFixture(t, name)
	tr := NewTranslator()
	var out []conversation.Event
	for i, l := range f.lines {
		if l.Dir == "send" {
			if f.msgs[i].Request.Subtype == "interrupt" {
				tr.MarkAborting()
			}
			if strings.Contains(string(l.Msg), `"content":"/compact`) {
				tr.MarkCompacting()
			}
			continue
		}
		out = append(out, tr.Handle(l.Msg)...)
	}
	return out
}

// eventKinds names each event, collapsing runs of the same delta.
func eventKinds(events []conversation.Event) []string {
	var out []string
	for _, event := range events {
		name := eventName(event)
		if len(out) > 0 && out[len(out)-1] == name && strings.HasPrefix(name, "delta") {
			continue
		}
		out = append(out, name)
	}
	return out
}

func eventName(event conversation.Event) string {
	switch e := event.(type) {
	case conversation.EventAgentStart:
		return "agent_start"
	case conversation.EventTurnStart:
		return fmt.Sprintf("turn_start %d", e.TurnIndex)
	case conversation.EventMessageStart:
		return "message_start " + string(e.Message.Role)
	case conversation.EventMessageDelta:
		return fmt.Sprintf("delta %s %s", e.Kind, e.Phase)
	case conversation.EventMessageEnd:
		return "message_end " + string(e.Message.Role)
	case conversation.EventPermissionMode:
		return "permission_mode " + e.Mode
	case conversation.EventToolStart:
		return "tool_start " + e.ToolName
	case conversation.EventToolEnd:
		return "tool_end " + e.ToolName
	case conversation.EventTurnEnd:
		return fmt.Sprintf("turn_end %d", e.TurnIndex)
	case conversation.EventAgentEnd:
		return "agent_end"
	case conversation.EventAgentSettled:
		return fmt.Sprintf("settled aborted=%v", e.Aborted)
	case conversation.EventCompactionStart:
		return "compaction_start " + e.Reason
	case conversation.EventCompactionEnd:
		return "compaction_end " + e.Reason
	default:
		return fmt.Sprintf("%T", event)
	}
}

func textTurn(turn int) []string {
	return []string{
		"agent_start", fmt.Sprintf("turn_start %d", turn), "message_start assistant",
		"delta text start", "delta text delta", "delta text end", "message_end assistant",
		fmt.Sprintf("turn_end %d", turn), "agent_end", "settled aborted=false",
	}
}

func TestTranslator_eventSequences(t *testing.T) {
	tests := []struct {
		name string
		want []string
	}{
		{"plain_turn", textTurn(0)},
		{"two_turns", append(textTurn(0), textTurn(1)...)},
		{"resume", textTurn(0)},
		{"tool_call", []string{
			"agent_start", "turn_start 0", "message_start assistant",
			"delta toolCall start", "delta toolCall delta", "tool_start Read", "delta toolCall end",
			"message_end assistant", "tool_end Read", "message_start toolResult", "message_end toolResult",
			"message_start assistant", "delta text start", "delta text delta", "delta text end",
			"message_end assistant", "turn_end 0", "agent_end", "settled aborted=false",
		}},
		{"compact", append(textTurn(0), "compaction_start manual", "compaction_end manual")},
		{"interrupt", append([]string{
			"agent_start", "turn_start 0", "message_start assistant",
			"delta text start", "delta text delta", "delta text end", "message_end assistant",
			"turn_end 0", "agent_end", "settled aborted=true",
		}, textTurn(1)[:len(textTurn(1))]...)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := eventKinds(translate(t, tt.name))
			if !slices.Equal(got, tt.want) {
				t.Fatalf("events:\n got  %q\n want %q", got, tt.want)
			}
		})
	}
}

func TestTranslator_messageEndMergesBlocksWithUsage(t *testing.T) {
	var end conversation.Message
	for _, event := range translate(t, "tool_call") {
		if e, ok := event.(conversation.EventMessageEnd); ok && e.Message.Role == conversation.RoleAssistant {
			end = e.Message
			break
		}
	}
	if len(end.Content) != 1 || end.Content[0].Kind != conversation.BlockToolCall || end.Content[0].Name != "Read" {
		t.Fatalf("content = %+v, want one Read tool call", end.Content)
	}
	if !strings.Contains(string(end.Content[0].Arguments), "notes.txt") {
		t.Fatalf("arguments = %s", end.Content[0].Arguments)
	}
	if end.StopReason != "toolUse" || end.Usage == nil || end.Usage.Output != 86 {
		t.Fatalf("stop %q usage %+v, want toolUse with 86 output tokens", end.StopReason, end.Usage)
	}
	if end.Provider != Provider || end.Model == "" {
		t.Fatalf("provider %q model %q", end.Provider, end.Model)
	}
}

func TestTranslator_toolResultCarriesNameAndDetails(t *testing.T) {
	for _, event := range translate(t, "tool_call") {
		if e, ok := event.(conversation.EventToolEnd); ok {
			if e.ToolName != "Read" || e.IsError || len(e.Result.Content) != 1 {
				t.Fatalf("tool end = %+v", e)
			}
			if !strings.Contains(e.Result.Content[0].Text, "beta") || e.Result.Details == nil {
				t.Fatalf("result = %+v", e.Result)
			}
			return
		}
	}
	t.Fatal("no tool end")
}

func TestTranslator_interruptedMessageStopsAsAborted(t *testing.T) {
	for _, event := range translate(t, "interrupt") {
		if e, ok := event.(conversation.EventMessageEnd); ok {
			if e.Message.StopReason != "aborted" {
				t.Fatalf("first message stop reason %q, want aborted", e.Message.StopReason)
			}
			return
		}
	}
	t.Fatal("no message end")
}

func TestTranslator_deniedToolEndsAsError(t *testing.T) {
	for _, event := range translate(t, "permission_denied") {
		if e, ok := event.(conversation.EventToolEnd); ok {
			if !e.IsError || e.ToolName != "Bash" {
				t.Fatalf("tool end = %+v, want a Bash error", e)
			}
			return
		}
	}
	t.Fatal("no tool end")
}

func TestTranslator_subagentLinesAreSkipped(t *testing.T) {
	for _, event := range translate(t, "subagent") {
		if e, ok := event.(conversation.EventToolStart); ok && e.ToolName != "Agent" && e.ToolName != "Task" {
			t.Fatalf("sub-agent tool %q reached the main stream", e.ToolName)
		}
	}
}

func TestTranslator_errorResultAddsErrorMessage(t *testing.T) {
	tr := NewTranslator()
	tr.Handle([]byte(`{"type":"system","subtype":"init","model":"m"}`))
	events := tr.Handle([]byte(`{"type":"result","subtype":"error_max_turns","is_error":true,"errors":["too many"]}`))
	end, ok := events[0].(conversation.EventMessageEnd)
	if !ok || end.Message.ErrorMessage != "too many" || end.Message.StopReason != "error" {
		t.Fatalf("events = %+v", events)
	}
	if settled, ok := events[len(events)-1].(conversation.EventAgentSettled); !ok || settled.Aborted {
		t.Fatalf("last event = %+v", events[len(events)-1])
	}
}

func TestTranslator_statsAddTurnsAndProcessCost(t *testing.T) {
	tr := NewTranslator()
	f := loadFixture(t, "two_turns")
	for _, l := range f.lines {
		if l.Dir == "recv" {
			tr.Handle(l.Msg)
		}
	}
	stats := tr.Stats
	if stats.AssistantMessages != 2 || stats.Usage.Output != 6 || stats.ContextTokens == nil {
		t.Fatalf("stats = %+v", stats)
	}
	if cost := stats.Usage.CostUSD; cost < 0.0027 || cost > 0.0029 {
		t.Fatalf("cost = %v, want the second turn's cumulative total", cost)
	}
}

func TestTranslator_compactionEndCarriesTokensAndSummary(t *testing.T) {
	var end conversation.EventCompactionEnd
	for _, event := range translate(t, "compact") {
		if e, ok := event.(conversation.EventCompactionEnd); ok {
			end = e
		}
	}
	if end.Result == nil || end.Result.TokensBefore != 21533 ||
		!strings.Contains(end.Result.Summary, "continued from a previous conversation") {
		t.Fatalf("end = %+v", end)
	}
}

func TestTranslator_failedCompactionEndsWithItsError(t *testing.T) {
	tr := NewTranslator()
	tr.MarkCompacting()
	var events []conversation.Event
	for _, raw := range []string{
		`{"type":"system","subtype":"status","status":"compacting"}`,
		`{"type":"system","subtype":"status","status":null,"compact_result":"failed","compact_error":"too short"}`,
		`{"type":"result","subtype":"success","num_turns":0}`,
	} {
		events = append(events, tr.Handle([]byte(raw))...)
	}
	got := eventKinds(events)
	if !slices.Equal(got, []string{"compaction_start manual", "compaction_end manual"}) {
		t.Fatalf("events %q", got)
	}
	if end := events[1].(conversation.EventCompactionEnd); end.ErrorMessage != "too short" {
		t.Fatalf("end = %+v", end)
	}
	if tr.Busy() {
		t.Fatal("translator still busy after the compaction's result")
	}
}

func TestTranslator_blockAfterEarlyToolResultJoinsItsMessage(t *testing.T) {
	tr := NewTranslator()
	var out []conversation.Event
	for _, raw := range []string{
		`{"type":"stream_event","event":{"type":"message_start","message":{"id":"msg_1","role":"assistant"}}}`,
		`{"type":"assistant","message":{"id":"msg_1","role":"assistant",` +
			`"content":[{"type":"tool_use","id":"toolu_1","name":"Read","input":{}}]}}`,
		`{"type":"user","uuid":"t1","message":{"role":"user",` +
			`"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"ok"}]}}`,
		`{"type":"assistant","message":{"id":"msg_1","role":"assistant",` +
			`"content":[{"type":"tool_use","id":"toolu_2","name":"Bash","input":{}}]}}`,
		`{"type":"stream_event","event":{"type":"message_stop"}}`,
	} {
		out = append(out, tr.Handle([]byte(raw))...)
	}
	var ends []string
	for _, event := range out {
		if e, ok := event.(conversation.EventMessageEnd); ok {
			ends = append(ends, fmt.Sprintf("%s %s %d", e.Message.Role, e.Message.MessageID, len(e.Message.Content)))
		}
	}
	if want := []string{"assistant msg_1 2", "toolResult t1 1"}; !slices.Equal(ends, want) {
		t.Fatalf("message ends = %q, want %q", ends, want)
	}
}
