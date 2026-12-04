package service

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// SessionMessage is one transcript message. Each implementation encodes with
// its own "role", so an encoder cannot mislabel a message.
type SessionMessage interface{ isSessionMessage() }

// ContentBlock is one block of message content. Each implementation encodes
// with its own "type".
type ContentBlock interface{ isContentBlock() }

type TextBlock struct {
	Text string `json:"text"`
}

type ThinkingBlock struct {
	Thinking string `json:"thinking"`
	Redacted bool   `json:"redacted,omitempty"`
}

type ToolCallBlock struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
}

type ImageBlock struct {
	Data     string `json:"data"`
	MimeType string `json:"mimeType"`
}

func (TextBlock) isContentBlock()     {}
func (ThinkingBlock) isContentBlock() {}
func (ToolCallBlock) isContentBlock() {}
func (ImageBlock) isContentBlock()    {}

func (b TextBlock) MarshalJSON() ([]byte, error) {
	type plain TextBlock
	return marshalTagged("type", "text", plain(b))
}

func (b ThinkingBlock) MarshalJSON() ([]byte, error) {
	type plain ThinkingBlock
	return marshalTagged("type", "thinking", plain(b))
}

func (b ToolCallBlock) MarshalJSON() ([]byte, error) {
	type plain ToolCallBlock
	if len(b.Arguments) == 0 {
		b.Arguments = json.RawMessage(`{}`)
	}
	return marshalTagged("type", "toolCall", plain(b))
}

func (b ImageBlock) MarshalJSON() ([]byte, error) {
	type plain ImageBlock
	return marshalTagged("type", "image", plain(b))
}

// MessageIdentity is shared by every message: messageId is assigned by the
// daemon; entryId is the transcript entry, set once the message is persisted.
type MessageIdentity struct {
	MessageID string `json:"messageId"`
	EntryID   string `json:"entryId,omitempty"`
	Timestamp int64  `json:"timestamp"`
}

type UserMessage struct {
	MessageIdentity
	Content []ContentBlock `json:"content"`
}

type AssistantMessage struct {
	MessageIdentity
	Content  []ContentBlock `json:"content"`
	Provider string         `json:"provider"`
	Model    string         `json:"model"`
	Usage    *Usage         `json:"usage,omitempty"`
	// StopReason is "stop", "length", "toolUse", "error" or "aborted"; empty
	// while streaming.
	StopReason   string `json:"stopReason,omitempty"`
	ErrorMessage string `json:"errorMessage,omitempty"`
	DurationMs   int64  `json:"durationMs,omitempty"`
}

type ToolResultMessage struct {
	MessageIdentity
	ToolCallID string         `json:"toolCallId"`
	ToolName   string         `json:"toolName"`
	Content    []ContentBlock `json:"content"`
	Details    any            `json:"details,omitempty"`
	IsError    bool           `json:"isError"`
}

type CustomMessage struct {
	MessageIdentity
	CustomType string         `json:"customType"`
	Content    []ContentBlock `json:"content"`
	Display    bool           `json:"display"`
	Details    any            `json:"details,omitempty"`
}

type CompactionSummaryMessage struct {
	MessageIdentity
	Summary      string `json:"summary"`
	TokensBefore int    `json:"tokensBefore"`
}

func (UserMessage) isSessionMessage()              {}
func (AssistantMessage) isSessionMessage()         {}
func (ToolResultMessage) isSessionMessage()        {}
func (CustomMessage) isSessionMessage()            {}
func (CompactionSummaryMessage) isSessionMessage() {}

func (m UserMessage) MarshalJSON() ([]byte, error) {
	type plain UserMessage
	m.Content = nonNilBlocks(m.Content)
	return marshalTagged("role", "user", plain(m))
}

func (m AssistantMessage) MarshalJSON() ([]byte, error) {
	type plain AssistantMessage
	m.Content = nonNilBlocks(m.Content)
	return marshalTagged("role", "assistant", plain(m))
}

func (m ToolResultMessage) MarshalJSON() ([]byte, error) {
	type plain ToolResultMessage
	m.Content = nonNilBlocks(m.Content)
	return marshalTagged("role", "toolResult", plain(m))
}

func (m CustomMessage) MarshalJSON() ([]byte, error) {
	type plain CustomMessage
	m.Content = nonNilBlocks(m.Content)
	return marshalTagged("role", "custom", plain(m))
}

func (m CompactionSummaryMessage) MarshalJSON() ([]byte, error) {
	type plain CompactionSummaryMessage
	return marshalTagged("role", "compactionSummary", plain(m))
}

// ToolResult is a tool's output as the desktop renders it.
type ToolResult struct {
	Content []ContentBlock `json:"content"`
	Details any            `json:"details,omitempty"`
}

func (r ToolResult) MarshalJSON() ([]byte, error) {
	type plain ToolResult
	r.Content = nonNilBlocks(r.Content)
	return json.Marshal(plain(r))
}

func nonNilBlocks(blocks []ContentBlock) []ContentBlock {
	if blocks == nil {
		return []ContentBlock{}
	}
	return blocks
}

// marshalTagged encodes value (a struct) with key: tag as its first member.
func marshalTagged(key, tag string, value any) ([]byte, error) {
	body, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	if len(body) < 2 || body[0] != '{' {
		return nil, fmt.Errorf("marshal %s %q: not an object", key, tag)
	}
	var out bytes.Buffer
	out.WriteString(`{"` + key + `":`)
	tagJSON, _ := json.Marshal(tag) // a string always encodes
	out.Write(tagJSON)
	if len(body) > 2 {
		out.WriteByte(',')
	}
	out.Write(body[1:])
	return out.Bytes(), nil
}
