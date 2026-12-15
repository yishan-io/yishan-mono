package claudestream

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

const (
	defaultPageSize = 100
	maxPageSize     = 500
)

// ErrEntryNotFound reports a page cursor that names no message.
var ErrEntryNotFound = errors.New("transcript entry not found")

// record holds the transcript record fields the history reader reads. Only
// user and assistant records are decoded: every other record type (session
// owner, API requests, attachments, titles, ...) is skipped unread.
type record struct {
	Type             string          `json:"type"`
	UUID             string          `json:"uuid"`
	Timestamp        string          `json:"timestamp"`
	IsMeta           bool            `json:"isMeta"`
	IsSidechain      bool            `json:"isSidechain"`
	IsCompactSummary bool            `json:"isCompactSummary"`
	Message          *apiMessage     `json:"message"`
	ToolUseResult    json.RawMessage `json:"toolUseResult"`
}

// ReadHistory reads a Claude Code transcript file into messages, oldest first.
func ReadHistory(path string) ([]conversation.Message, error) { return readHistory(path, false) }

// readHistory reads a session's transcript, or with sidechain a sub-agent's,
// whose records are all marked as a side chain.
func readHistory(path string, sidechain bool) ([]conversation.Message, error) {
	handle, err := os.Open(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, fmt.Errorf("open claude transcript: %w", err)
	}
	defer handle.Close()
	h := &historyBuilder{toolNames: map[string]string{}, assistantIDs: map[string]bool{}, sidechain: sidechain}
	reader := bufio.NewReaderSize(handle, 256<<10)
	for {
		raw, readErr := reader.ReadBytes('\n')
		h.add(raw)
		if errors.Is(readErr, io.EOF) {
			return h.messages, nil
		}
		if readErr != nil {
			return nil, fmt.Errorf("read claude transcript: %w", readErr)
		}
	}
}

// Page returns the last limit messages before beforeEntryID (all when it is
// empty), and whether older ones remain.
func Page(messages []conversation.Message, beforeEntryID string, limit int) (conversation.MessagePage, error) {
	if limit <= 0 {
		limit = defaultPageSize
	}
	limit = min(limit, maxPageSize)
	end := len(messages)
	if beforeEntryID != "" {
		end = -1
		for i, message := range messages {
			if message.EntryID == beforeEntryID {
				end = i
				break
			}
		}
		if end < 0 {
			return conversation.MessagePage{}, fmt.Errorf("%w: %s", ErrEntryNotFound, beforeEntryID)
		}
	}
	start := max(0, end-limit)
	page := append([]conversation.Message{}, messages[start:end]...)
	return conversation.MessagePage{Messages: page, HasMore: start > 0}, nil
}

type historyBuilder struct {
	messages  []conversation.Message
	toolNames map[string]string
	// assistantID is the API message id of the open assistant message; its
	// next block joins messages[assistant]. Tool results do not close it:
	// Claude Code runs some tools while the message still streams, so a block
	// of the same message can follow their results.
	assistant   int
	assistantID string
	// assistantIDs are the API message ids already used, to keep ids unique.
	assistantIDs map[string]bool
	// sidechain reads a sub-agent's records instead of the main thread's.
	sidechain bool
}

func (h *historyBuilder) add(raw []byte) {
	raw = bytes.TrimSpace(raw)
	if !bytes.Contains(raw, []byte(`"type":"user"`)) && !bytes.Contains(raw, []byte(`"type":"assistant"`)) {
		return
	}
	var r record
	if json.Unmarshal(raw, &r) != nil || r.Message == nil || r.IsSidechain != h.sidechain {
		return
	}
	switch r.Type {
	case "assistant":
		h.addAssistant(r)
	case "user":
		if !r.IsMeta && !onlyToolResults(r.Message.Content) {
			h.assistantID = ""
		}
		h.addUser(r)
	}
}

// addAssistant merges the per-block records of one API message.
func (h *historyBuilder) addAssistant(r record) {
	content := blocks(r.Message.Content)
	for _, block := range content {
		if block.Type == "tool_use" {
			h.toolNames[block.ID] = block.Name
		}
	}
	mapped := toBlocks(content)
	if h.assistantID != "" && h.assistantID == r.Message.ID {
		message := &h.messages[h.assistant]
		message.Content = append(message.Content, mapped...)
		if r.Message.Usage != nil {
			message.Usage = toUsage(r.Message.Usage)
		}
		message.StopReason = stopReasonOf(message.Content)
		return
	}
	h.assistantID, h.assistant = r.Message.ID, len(h.messages)
	id := r.Message.ID
	if h.assistantIDs[id] { // the API message id came back after a prompt
		id = r.UUID
	}
	h.assistantIDs[id] = true
	h.messages = append(h.messages, conversation.Message{
		Role: conversation.RoleAssistant, MessageID: id, EntryID: r.UUID,
		Timestamp: parseTimestamp(r.Timestamp), Provider: Provider, Model: r.Message.Model,
		Usage: toUsage(r.Message.Usage), Content: mapped, StopReason: stopReasonOf(mapped),
	})
}

// onlyToolResults says a user record carries tool results and nothing else.
func onlyToolResults(raw json.RawMessage) bool {
	content := blocks(raw)
	for _, block := range content {
		if block.Type != "tool_result" {
			return false
		}
	}
	return len(content) > 0
}

func stopReasonOf(content []conversation.Block) string {
	for _, block := range content {
		if block.Kind == conversation.BlockToolCall {
			return "toolUse"
		}
	}
	return "stop"
}

// addUser maps a typed prompt, a compaction summary or tool results; injected
// context, command echoes and the interrupt marker are left out.
func (h *historyBuilder) addUser(r record) {
	if r.IsMeta {
		return
	}
	timestamp := parseTimestamp(r.Timestamp)
	content := blocks(r.Message.Content)
	if r.IsCompactSummary {
		h.messages = append(h.messages, conversation.Message{
			Role: conversation.RoleCompactionSummary, MessageID: r.UUID, EntryID: r.UUID, Timestamp: timestamp,
			Summary: conversation.TextOf(&conversation.Message{Content: toBlocks(content)}),
		})
		return
	}
	var results int
	for _, block := range content {
		if block.Type != "tool_result" {
			continue
		}
		message := toolResultMessage(block, h.toolNames[block.ToolUseID], r.ToolUseResult)
		message.MessageID, message.EntryID, message.Timestamp = r.UUID, r.UUID, timestamp
		if results > 0 { // one record answering several calls: keep ids unique
			message.MessageID = fmt.Sprintf("%s-%d", r.UUID, results)
			message.EntryID = message.MessageID
		}
		results++
		h.messages = append(h.messages, message)
	}
	if results > 0 {
		return
	}
	mapped := toBlocks(content)
	if !isTypedPrompt(mapped) {
		return
	}
	h.messages = append(h.messages, conversation.Message{
		Role: conversation.RoleUser, MessageID: r.UUID, EntryID: r.UUID, Timestamp: timestamp, Content: mapped,
	})
}

// isTypedPrompt leaves out the CLI's own user records: command echoes and
// output (they start with a tag) and the interrupt marker.
func isTypedPrompt(content []conversation.Block) bool {
	if len(content) == 0 {
		return false
	}
	text := conversation.TextOf(&conversation.Message{Content: content})
	if text == "" {
		return true // images only
	}
	return !strings.HasPrefix(text, "<") && !strings.HasPrefix(text, "[Request interrupted")
}
