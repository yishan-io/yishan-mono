package claudestream

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

func readHistoryFixture(t *testing.T) []conversation.Message {
	t.Helper()
	messages, err := ReadHistory(filepath.Join("testdata", "transcript", "history.jsonl"))
	if err != nil {
		t.Fatalf("read history: %v", err)
	}
	return messages
}

func TestReadHistory_mapsUserAssistantAndToolRecords(t *testing.T) {
	messages := readHistoryFixture(t)
	var got []string
	for _, message := range messages {
		got = append(got, string(message.Role)+" "+message.EntryID)
	}
	want := []string{"user u1", "assistant a1", "toolResult t1", "assistant a3", "compactionSummary c1", "user u4"}
	if !slices.Equal(got, want) {
		t.Fatalf("messages = %q, want %q", got, want)
	}
}

func TestReadHistory_mergesBlocksOfOneAPIMessage(t *testing.T) {
	assistant := readHistoryFixture(t)[1]
	if assistant.MessageID != "msg_1" || len(assistant.Content) != 2 {
		t.Fatalf("assistant = %+v", assistant)
	}
	if assistant.Content[0].Kind != conversation.BlockThinking || assistant.Content[1].Name != "Read" {
		t.Fatalf("content = %+v", assistant.Content)
	}
	if assistant.StopReason != "toolUse" || assistant.Usage == nil || assistant.Usage.Output != 20 {
		t.Fatalf("stop %q usage %+v", assistant.StopReason, assistant.Usage)
	}
}

func TestReadHistory_toolResultNamesItsTool(t *testing.T) {
	result := readHistoryFixture(t)[2]
	if result.ToolName != "Read" || result.ToolCallID != "toolu_1" || result.Details == nil {
		t.Fatalf("tool result = %+v", result)
	}
	if conversation.TextOf(&result) == "" {
		t.Fatal("tool result has no text")
	}
}

func TestReadHistory_missingFileIsEmpty(t *testing.T) {
	messages, err := ReadHistory(filepath.Join(t.TempDir(), "none.jsonl"))
	if err != nil || len(messages) != 0 {
		t.Fatalf("messages %v err %v", messages, err)
	}
}

func TestPage_pagesBackwardsFromCursor(t *testing.T) {
	messages := readHistoryFixture(t)
	page, err := Page(messages, "", 2)
	if err != nil || !page.HasMore || len(page.Messages) != 2 || page.Messages[0].EntryID != "c1" {
		t.Fatalf("first page = %+v, %v", page, err)
	}
	page, err = Page(messages, "c1", 10)
	if err != nil || page.HasMore || len(page.Messages) != 4 {
		t.Fatalf("second page = %+v, %v", page, err)
	}
	if _, err := Page(messages, "nope", 10); !errors.Is(err, ErrEntryNotFound) {
		t.Fatalf("unknown cursor err = %v", err)
	}
}

func TestReadHistory_joinsBlocksThatFollowEarlyToolResults(t *testing.T) {
	messages, err := ReadHistory(filepath.Join("testdata", "transcript", "repeated-message-id.jsonl"))
	if err != nil {
		t.Fatalf("read history: %v", err)
	}
	var got []string
	for _, message := range messages {
		got = append(got, string(message.Role)+" "+message.MessageID)
	}
	want := []string{
		"user u1", "assistant msg_1", "toolResult t1", "toolResult t2", "toolResult t3", "user u2", "assistant a6",
	}
	if !slices.Equal(got, want) {
		t.Fatalf("messages = %q, want %q", got, want)
	}
	var names []string
	for _, block := range messages[1].Content {
		names = append(names, string(block.Kind)+" "+block.Name)
	}
	wantNames := []string{
		"thinking ", "text ", "toolCall mcp__artifacts__read_file",
		"toolCall mcp__artifacts__list_files", "toolCall Bash",
	}
	if !slices.Equal(names, wantNames) || messages[1].Usage == nil || messages[1].Usage.Output != 40 {
		t.Fatalf("content = %q, usage %+v", names, messages[1].Usage)
	}
}
