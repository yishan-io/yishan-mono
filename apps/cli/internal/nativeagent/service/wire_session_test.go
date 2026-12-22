package service

import (
	"encoding/json"
	"errors"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/rpc"
)

var updateWire = flag.Bool("update", false, "rewrite the agent session wire golden file")

// sampleEvents has one of every session event, so the golden file pins the
// whole wire format.
func sampleEvents() []SessionEvent {
	return append(sampleTranscriptEvents(), sampleStateEvents()...)
}

// sampleTranscriptEvents covers the run, message and tool events.
func sampleTranscriptEvents() []SessionEvent {
	assistant := AssistantMessage{
		MessageIdentity: MessageIdentity{MessageID: "m2", EntryID: "e2", Timestamp: 2},
		Content: []ContentBlock{
			ThinkingBlock{Thinking: "consider"},
			TextBlock{Text: "Listing files."},
			ToolCallBlock{ID: "call-1", Name: "ls", Arguments: json.RawMessage(`{"path":"."}`)},
		},
		Provider: "deepseek", Model: "deepseek-flash", StopReason: "toolUse",
		Usage: &Usage{Input: 10, Output: 5, CacheRead: 3584, TotalTokens: 3599},
	}
	result := ToolResult{Content: []ContentBlock{TextBlock{Text: "a.txt"}}, Details: map[string]any{"count": 1}}
	return []SessionEvent{
		AgentStartEvent{},
		TurnStartEvent{TurnIndex: 0},
		MessageStartEvent{
			Message: UserMessage{
				MessageIdentity: MessageIdentity{MessageID: "m1", EntryID: "e1", Timestamp: 1},
				Content: []ContentBlock{
					TextBlock{Text: "list files"},
					ImageBlock{Data: "aGk=", MimeType: "image/png"},
				},
			},
		},
		MessageStartEvent{
			Message: AssistantMessage{
				MessageIdentity: MessageIdentity{MessageID: "m2", Timestamp: 2},
				Provider:        "deepseek",
				Model:           "deepseek-flash",
			},
		},
		MessageDeltaEvent{MessageID: "m2", ContentIndex: 1, Kind: "text", Phase: "delta", Delta: "Listing"},
		MessageDeltaEvent{
			MessageID:    "m2",
			ContentIndex: 2,
			Kind:         "toolCall",
			Phase:        "start",
			ToolCallID:   "call-1",
			ToolName:     "ls",
		},
		MessageEndEvent{Message: assistant},
		ToolExecutionStartEvent{ToolCallID: "call-1", ToolName: "ls", Args: json.RawMessage(`{"path":"."}`)},
		ToolExecutionUpdateEvent{ToolCallID: "call-1", ToolName: "ls", PartialResult: ToolResult{}},
		ToolExecutionEndEvent{ToolCallID: "call-1", ToolName: "ls", Result: result},
		MessageEndEvent{
			Message: ToolResultMessage{
				MessageIdentity: MessageIdentity{MessageID: "m3", EntryID: "e3", Timestamp: 3},
				ToolCallID:      "call-1",
				ToolName:        "ls",
				Content:         result.Content,
			},
		},
	}
}

// sampleStateEvents covers queue, compaction, UI, state and subagent events.
func sampleStateEvents() []SessionEvent {
	question := UIRequest{
		RequestID: "r1",
		Question: UIQuestion{
			Kind:          "choice",
			Text:          "Which DB?",
			Options:       []UIQuestionOption{{Title: "sqlite"}, {Title: "postgres", Description: "bigger"}},
			AllowFreeform: true,
		},
	}
	return []SessionEvent{
		QueueUpdateEvent{Steering: []string{"also X"}, FollowUp: []string{}},
		CompactionStartEvent{Reason: "manual"},
		CompactionEndEvent{
			Reason: "manual",
			Result: &CompactionResult{Summary: "s", FirstKeptEntryID: "e2", TokensBefore: 4096},
		},
		MessageEndEvent{
			Message: CompactionSummaryMessage{
				MessageIdentity: MessageIdentity{MessageID: "m4", EntryID: "e4", Timestamp: 4},
				Summary:         "s",
				TokensBefore:    4096,
			},
		},
		MessageEndEvent{
			Message: CustomMessage{
				MessageIdentity: MessageIdentity{MessageID: "m5", Timestamp: 5},
				CustomType:      "subagent-completion",
				Content:         []ContentBlock{TextBlock{Text: "done"}},
				Display:         true,
			},
		},
		UIRequestEvent{Request: question},
		UIRequestEndEvent{RequestID: "r1", Outcome: "answered"},
		UINotifyEvent{Message: "saved", Level: "info"},
		ModelChangedEvent{
			Model: ModelInfo{
				Provider:       "deepseek",
				ID:             "deepseek-flash",
				Name:           "DeepSeek Flash",
				ContextWindow:  128000,
				SupportsImages: false,
			},
		},
		ThinkingLevelChangedEvent{Level: "medium"},
		SessionInfoEvent{Name: "refactor"},
		TurnEndEvent{TurnIndex: 0},
		AgentEndEvent{},
		AgentSettledEvent{},
		SubagentStartedEvent{
			RunID: "run-1", ChildSessionID: "child-1", Role: "explore", Background: true, Status: "running",
			Prompt: "find the config", ToolCallID: "call-2",
		},
		SubagentFinishedEvent{
			RunID:          "run-1",
			ChildSessionID: "child-1",
			Role:           "explore",
			Status:         "cancelled",
			Cause:          "user",
		},
		BackgroundCommandEvent{BackgroundCommand{
			TaskID: "bs8pv1yrs", ToolCallID: "call-3", Description: "Sleep then echo", Status: "failed",
			Summary: `Background command "Sleep then echo" failed with exit code 3`,
		}},
		PromptSuggestionEvent{Suggestion: "now run the tests"},
		SessionEndEvent{Reason: "stopped"},
	}
}

func TestAgentSessionEventsMatchGolden(t *testing.T) {
	var lines []string
	for i, event := range sampleEvents() {
		raw, err := json.Marshal(
			SessionEventEnvelope{SessionID: "s1", TabID: "t1", WorkspaceID: "w1", Seq: uint64(i + 1), Event: event},
		)
		if err != nil {
			t.Fatalf("%T: %v", event, err)
		}
		lines = append(lines, string(raw))
	}
	got := strings.Join(lines, "\n") + "\n"
	path := filepath.Join("testdata", "agent_session_events.golden.jsonl")
	if *updateWire {
		if err := os.MkdirAll("testdata", 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read golden (run with -update to create it): %v", err)
	}
	if got != string(want) {
		t.Fatalf(
			"wire format changed; if intended, update the protocol doc and the TS types, then rerun with -update:\n%s",
			got,
		)
	}
}

// Every event and message carries its discriminator first, and empty content
// encodes as [] rather than null.
func TestAgentSessionWireDiscriminators(t *testing.T) {
	for _, event := range sampleEvents() {
		raw, err := json.Marshal(SessionEventEnvelope{Event: event})
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(raw), `"event":{"type":"`+event.SessionEventType()+`"`) {
			t.Errorf("%T encodes as %s", event, raw)
		}
	}
	raw, _ := json.Marshal(AssistantMessage{})
	if !strings.HasPrefix(string(raw), `{"role":"assistant"`) || !strings.Contains(string(raw), `"content":[]`) {
		t.Fatalf("empty assistant message = %s", raw)
	}
	raw, _ = json.Marshal(ToolCallBlock{ID: "c", Name: "n"})
	if !strings.Contains(string(raw), `"arguments":{}`) {
		t.Fatalf("tool call without arguments = %s", raw)
	}
}

func TestAgentSessionErrorCarriesReasonInData(t *testing.T) {
	err := NewAgentSessionError(rpc.CodeNotFound, ReasonSessionNotFound, "agent session not found: s1")
	wrapped := errors.Join(errors.New("context"), err)
	mapped := rpc.MapError(wrapped)
	raw, _ := json.Marshal(mapped)
	if want := `{"code":-32004,"message":"agent session not found: s1","data":{"reason":"SESSION_NOT_FOUND"}}`; string(
		raw,
	) != want {
		t.Fatalf("mapped error = %s, want %s", raw, want)
	}
	plain, _ := json.Marshal(rpc.MapError(rpc.NewError(rpc.CodeInvalidParams, "bad")))
	if strings.Contains(string(plain), "data") {
		t.Fatalf("an error without data encodes %s", plain)
	}
}
