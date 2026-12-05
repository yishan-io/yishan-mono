// Package conversation is the Yishan agent's own vocabulary for a session's
// conversation: transcript messages and their content blocks, the events a
// running session emits, and the mapping from the SDK's messages, events and
// stored transcript entries to them.
package conversation

import (
	"encoding/json"
	"strings"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
)

// Role is a transcript message's role.
type Role string

const (
	RoleUser              Role = "user"
	RoleAssistant         Role = "assistant"
	RoleToolResult        Role = "toolResult"
	RoleCustom            Role = "custom"
	RoleCompactionSummary Role = "compactionSummary"
)

// BlockKind is a content block's kind.
type BlockKind string

const (
	BlockText     BlockKind = "text"
	BlockThinking BlockKind = "thinking"
	BlockToolCall BlockKind = "toolCall"
	BlockImage    BlockKind = "image"
)

// Block is one block of message content; the fields used depend on Kind.
type Block struct {
	Kind      BlockKind
	Text      string          // text
	Thinking  string          // thinking
	Redacted  bool            // thinking
	ID        string          // toolCall
	Name      string          // toolCall
	Arguments json.RawMessage // toolCall
	Data      string          // image, base64
	MimeType  string          // image
}

// Usage is a message's token usage.
type Usage struct {
	Input, Output, CacheRead, CacheWrite, TotalTokens int
	CostUSD                                           float64
}

// Message is one transcript message; the fields used depend on Role.
// MessageID identifies it in events; EntryID is its transcript entry once it
// is persisted.
type Message struct {
	Role      Role
	MessageID string
	EntryID   string
	Timestamp int64
	Content   []Block

	Provider, Model, StopReason, ErrorMessage string // assistant
	Usage                                     *Usage // assistant
	DurationMs                                int64  // assistant

	ToolCallID, ToolName string // toolResult
	IsError              bool   // toolResult
	Details              any    // toolResult, custom

	CustomType string // custom
	Display    bool   // custom

	Summary      string // compactionSummary
	TokensBefore int    // compactionSummary
}

// TextOf is the text of the message's text blocks, trimmed; "" for nil.
func TextOf(message *Message) string {
	if message == nil {
		return ""
	}
	var parts []string
	for _, block := range message.Content {
		if block.Kind == BlockText && block.Text != "" {
			parts = append(parts, block.Text)
		}
	}
	return strings.TrimSpace(strings.Join(parts, "\n"))
}

// ConvertMessage maps an SDK message. System messages and empty ones report
// false: they are not part of the transcript the user sees.
func ConvertMessage(message agent.AgentMessage) (Message, bool) {
	switch {
	case message.User != nil:
		return Message{
			Role:      RoleUser,
			Timestamp: message.User.Timestamp,
			Content:   userBlocks(message.User.Content),
		}, true
	case message.Assistant != nil:
		return assistantMessage(message.Assistant), true
	case message.ToolResult != nil:
		result := message.ToolResult
		return Message{
			Role:       RoleToolResult,
			Timestamp:  result.Timestamp,
			ToolCallID: result.ToolCallID,
			ToolName:   result.ToolName,
			Content:    resultBlocks(result.Content),
			IsError:    result.IsError,
			Details:    result.Details,
		}, true
	case message.Custom != nil:
		return customMessage(message.Custom)
	default:
		return Message{}, false
	}
}

func assistantMessage(assistant *agent.AssistantMessage) Message {
	out := Message{
		Role:         RoleAssistant,
		Timestamp:    assistant.Timestamp,
		Content:      assistantBlocks(assistant.Content),
		Provider:     assistant.Provider,
		Model:        assistant.ModelID,
		StopReason:   string(assistant.StopReason),
		ErrorMessage: assistant.ErrorMessage,
	}
	if assistant.DurationMs != nil {
		out.DurationMs = *assistant.DurationMs
	}
	if usage := assistant.Usage; usage != nil {
		out.Usage = &Usage{
			Input:       usage.Input,
			Output:      usage.Output,
			CacheRead:   usage.CacheRead,
			CacheWrite:  usage.CacheWrite,
			TotalTokens: usage.TotalTokens,
			CostUSD:     usage.Cost.Total,
		}
	}
	return out
}

// customMessage maps the coding layer's custom roles. Roles without a
// transcript form of their own (bash executions, branch summaries) become
// custom messages named after the role, with the raw members as details.
func customMessage(members map[string]any) (Message, bool) {
	role, _ := members["role"].(string)
	timestamp := int64Of(members["timestamp"])
	switch role {
	case agent.RoleCompactionSummary:
		summary, _ := members["summary"].(string)
		return Message{
			Role:         RoleCompactionSummary,
			Timestamp:    timestamp,
			Summary:      summary,
			TokensBefore: int(int64Of(members["tokensBefore"])),
		}, true
	case agent.RoleCustom:
		customType, _ := members["customType"].(string)
		display, _ := members["display"].(bool)
		return Message{Role: RoleCustom, Timestamp: timestamp, CustomType: customType, Display: display,
			Content: looseBlocks(members["content"]), Details: members["details"]}, true
	case "":
		return Message{}, false
	default:
		return Message{Role: RoleCustom, Timestamp: timestamp, CustomType: role, Details: members}, true
	}
}

func userBlocks(content ai.UserContent) []Block {
	switch value := content.(type) {
	case ai.UserText:
		return []Block{{Kind: BlockText, Text: string(value)}}
	case ai.UserContentBlocks:
		blocks := make([]Block, 0, len(value))
		for _, block := range value {
			if converted, ok := contentBlock(block); ok {
				blocks = append(blocks, converted)
			}
		}
		return blocks
	default:
		return []Block{}
	}
}

func assistantBlocks(content []ai.AssistantContentBlock) []Block {
	blocks := make([]Block, 0, len(content))
	for _, block := range content {
		if converted, ok := contentBlock(block); ok {
			blocks = append(blocks, converted)
		}
	}
	return blocks
}

func resultBlocks(content []ai.ToolResultMessageContent) []Block {
	blocks := make([]Block, 0, len(content))
	for _, block := range content {
		if converted, ok := contentBlock(block); ok {
			blocks = append(blocks, converted)
		}
	}
	return blocks
}

func contentBlock(block any) (Block, bool) {
	switch value := block.(type) {
	case ai.TextContent:
		return Block{Kind: BlockText, Text: value.Text}, true
	case ai.ThinkingContent:
		return Block{Kind: BlockThinking, Thinking: value.Thinking, Redacted: value.Redacted}, true
	case ai.ToolCall:
		arguments, err := json.Marshal(value.Arguments)
		if err != nil || value.Arguments == nil {
			arguments = json.RawMessage(`{}`)
		}
		return Block{Kind: BlockToolCall, ID: value.ID, Name: value.Name, Arguments: arguments}, true
	case ai.ImageContent:
		return Block{Kind: BlockImage, Data: value.Data, MimeType: value.MimeType}, true
	default:
		return Block{}, false
	}
}

// looseBlocks reads custom-message content, which is a string or a list of
// {type, text | data, mimeType} objects.
func looseBlocks(content any) []Block {
	switch value := content.(type) {
	case string:
		return []Block{{Kind: BlockText, Text: value}}
	case []any:
		blocks := make([]Block, 0, len(value))
		for _, item := range value {
			object, _ := item.(map[string]any)
			switch object["type"] {
			case "text":
				text, _ := object["text"].(string)
				blocks = append(blocks, Block{Kind: BlockText, Text: text})
			case "image":
				data, _ := object["data"].(string)
				mimeType, _ := object["mimeType"].(string)
				blocks = append(blocks, Block{Kind: BlockImage, Data: data, MimeType: mimeType})
			}
		}
		return blocks
	default:
		return []Block{}
	}
}

func int64Of(value any) int64 {
	switch number := value.(type) {
	case float64:
		return int64(number)
	case int64:
		return number
	case int:
		return int64(number)
	case json.Number:
		parsed, _ := number.Int64()
		return parsed
	default:
		return 0
	}
}
