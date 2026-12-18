package claudestream

import "encoding/json"

// line is one stream-json line from Claude Code's stdout. Only the fields the
// runtime reads are decoded; the rest stay in the raw line.
type line struct {
	Type            string          `json:"type"`
	Subtype         string          `json:"subtype"`
	SessionID       string          `json:"session_id"`
	UUID            string          `json:"uuid"`
	ParentToolUseID *string         `json:"parent_tool_use_id"`
	Model           string          `json:"model"`
	PermissionMode  string          `json:"permissionMode"`
	Event           *streamEvent    `json:"event"`
	Message         *apiMessage     `json:"message"`
	ToolUseResult   json.RawMessage `json:"tool_use_result"`
	Timestamp       string          `json:"timestamp"`
	// IsSynthetic marks a user line the CLI wrote, such as a compaction summary.
	IsSynthetic bool `json:"isSynthetic"`
	// result
	IsError        bool     `json:"is_error"`
	Result         *string  `json:"result"`
	TerminalReason string   `json:"terminal_reason"`
	TotalCostUSD   float64  `json:"total_cost_usd"`
	Usage          *usage   `json:"usage"`
	Errors         []string `json:"errors"`
	// ModelUsage is a result's usage per resolved model id.
	ModelUsage map[string]modelUsage `json:"modelUsage"`
	// system/status and system/compact_boundary
	Status          *string          `json:"status"`
	CompactResult   string           `json:"compact_result"`
	CompactError    string           `json:"compact_error"`
	CompactMetadata *compactMetadata `json:"compact_metadata"`
	NumTurns        *int             `json:"num_turns"`
	// sub-agents: a child's lines carry AgentID; system/task_* lines the rest
	AgentID        string            `json:"agent_id"`
	TaskID         string            `json:"task_id"`
	TaskType       string            `json:"task_type"`
	ToolUseID      string            `json:"tool_use_id"`
	SubagentType   string            `json:"subagent_type"`
	Description    string            `json:"description"`
	Prompt         string            `json:"prompt"`
	IsBackgrounded bool              `json:"is_backgrounded"`
	Summary        string            `json:"summary"`
	Tasks          []json.RawMessage `json:"tasks"`
	// prompt_suggestion
	Suggestion string `json:"suggestion"`
	// control
	RequestID string          `json:"request_id"`
	Request   json.RawMessage `json:"request"`
	Response  *controlReply   `json:"response"`
}

// isSubagent says the line belongs to a sub-agent's stream.
func (l line) isSubagent() bool { return l.ParentToolUseID != nil && *l.ParentToolUseID != "" }

type streamEvent struct {
	Type         string          `json:"type"`
	Index        int             `json:"index"`
	Message      *apiMessage     `json:"message"`
	ContentBlock *contentBlock   `json:"content_block"`
	Delta        json.RawMessage `json:"delta"`
	Usage        *usage          `json:"usage"`
}

// blockDelta is a content_block_delta's or message_delta's delta.
type blockDelta struct {
	Type        string `json:"type"`
	Text        string `json:"text"`
	Thinking    string `json:"thinking"`
	PartialJSON string `json:"partial_json"`
	StopReason  string `json:"stop_reason"`
}

type apiMessage struct {
	ID      string          `json:"id"`
	Role    string          `json:"role"`
	Model   string          `json:"model"`
	Content json.RawMessage `json:"content"`
	Usage   *usage          `json:"usage"`
}

type contentBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Thinking  string          `json:"thinking"`
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Input     json.RawMessage `json:"input"`
	ToolUseID string          `json:"tool_use_id"`
	Content   json.RawMessage `json:"content"`
	IsError   bool            `json:"is_error"`
	Source    *imageSource    `json:"source"`
}

type imageSource struct {
	Type      string `json:"type"`
	MediaType string `json:"media_type"`
	Data      string `json:"data"`
}

type usage struct {
	InputTokens              int `json:"input_tokens"`
	OutputTokens             int `json:"output_tokens"`
	CacheReadInputTokens     int `json:"cache_read_input_tokens"`
	CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
	// TotalTokens is a sub-agent task's total.
	TotalTokens int `json:"total_tokens"`
}

// compactMetadata describes a compaction at its boundary.
type compactMetadata struct {
	Trigger    string `json:"trigger"`
	PreTokens  int    `json:"pre_tokens"`
	PostTokens int    `json:"post_tokens"`
}

// modelUsage is one model's share of a result; only its limits are read.
type modelUsage struct {
	ContextWindow int `json:"contextWindow"`
}

type controlReply struct {
	Subtype   string          `json:"subtype"`
	RequestID string          `json:"request_id"`
	Response  json.RawMessage `json:"response"`
	Error     string          `json:"error"`
	ErrorCode string          `json:"error_code"`
}

// controlRequestBody is the subtype of a control request from the CLI.
type controlRequestBody struct {
	Subtype   string `json:"subtype"`
	ToolName  string `json:"tool_name"`
	ToolUseID string `json:"tool_use_id"`
}

// blocks decodes message content, which is either a string or a list of blocks.
func blocks(raw json.RawMessage) []contentBlock {
	if len(raw) == 0 {
		return nil
	}
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return []contentBlock{{Type: "text", Text: text}}
	}
	var out []contentBlock
	_ = json.Unmarshal(raw, &out) // unknown shapes carry no blocks
	return out
}
