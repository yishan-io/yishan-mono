package claudestream

import (
	"encoding/json"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// Provider is the provider a Claude session's assistant messages name.
const Provider = "anthropic"

// toBlock maps one assistant or user content block; tool results and empty
// blocks report false.
func toBlock(block contentBlock) (conversation.Block, bool) {
	switch block.Type {
	case "text":
		return conversation.Block{Kind: conversation.BlockText, Text: block.Text}, block.Text != ""
	case "thinking":
		return conversation.Block{Kind: conversation.BlockThinking, Thinking: block.Thinking}, block.Thinking != ""
	case "redacted_thinking":
		return conversation.Block{Kind: conversation.BlockThinking, Redacted: true}, true
	case "tool_use":
		return conversation.Block{
			Kind: conversation.BlockToolCall, ID: block.ID, Name: block.Name, Arguments: objectOrEmpty(block.Input),
		}, true
	case "image":
		if block.Source == nil || block.Source.Type != "base64" {
			return conversation.Block{}, false
		}
		return conversation.Block{
			Kind: conversation.BlockImage, Data: block.Source.Data, MimeType: block.Source.MediaType,
		}, true
	default:
		return conversation.Block{}, false
	}
}

// toBlocks maps content blocks, leaving out tool results and empty blocks.
func toBlocks(content []contentBlock) []conversation.Block {
	out := make([]conversation.Block, 0, len(content))
	for _, block := range content {
		if mapped, ok := toBlock(block); ok {
			out = append(out, mapped)
		}
	}
	return out
}

// toolResultMessage maps a tool_result block to a toolResult message.
func toolResultMessage(block contentBlock, toolName string, details json.RawMessage) conversation.Message {
	message := conversation.Message{
		Role: conversation.RoleToolResult, ToolCallID: block.ToolUseID, ToolName: toolName,
		Content: toBlocks(blocks(block.Content)), IsError: block.IsError,
	}
	if len(details) > 0 && string(details) != "null" {
		message.Details = details
	}
	return message
}

func toUsage(u *usage) *conversation.Usage {
	if u == nil {
		return nil
	}
	out := &conversation.Usage{
		Input: u.InputTokens, Output: u.OutputTokens,
		CacheRead: u.CacheReadInputTokens, CacheWrite: u.CacheCreationInputTokens,
	}
	out.TotalTokens = out.Input + out.Output + out.CacheRead + out.CacheWrite
	return out
}

// toStopReason maps an Anthropic stop reason to the agent session's.
func toStopReason(reason string) string {
	switch reason {
	case "tool_use":
		return "toolUse"
	case "max_tokens", "model_context_window_exceeded":
		return "length"
	case "refusal":
		return "error"
	default:
		return "stop"
	}
}

func objectOrEmpty(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || !json.Valid(raw) || string(raw) == "null" {
		return json.RawMessage(`{}`)
	}
	return raw
}

// parseTimestamp reads an RFC 3339 timestamp as Unix milliseconds; 0 when absent.
func parseTimestamp(value string) int64 {
	if value == "" {
		return 0
	}
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return 0
	}
	return parsed.UnixMilli()
}
