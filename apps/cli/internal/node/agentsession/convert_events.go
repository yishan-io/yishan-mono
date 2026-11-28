package agentsession

import (
	"encoding/json"

	"yishan/apps/cli/internal/nativeagent/host"
	"yishan/apps/cli/internal/rpc"
)

// toWireEvent maps a host event to its wire event; unknown events map to nil.
func toWireEvent(event host.Event) rpc.SessionEvent {
	switch e := event.(type) {
	case host.EventMessageStart:
		return rpc.MessageStartEvent{Message: toWireMessage(e.Message)}
	case host.EventMessageDelta:
		return rpc.MessageDeltaEvent{MessageID: e.MessageID, ContentIndex: e.ContentIndex, Kind: string(e.Kind), Phase: string(e.Phase),
			Delta: e.Delta, ToolCallID: e.ToolCallID, ToolName: e.ToolName}
	case host.EventMessageEnd:
		return rpc.MessageEndEvent{Message: toWireMessage(e.Message)}
	case host.EventToolStart:
		return rpc.ToolExecutionStartEvent{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Args: jsonOrEmpty(e.Args)}
	case host.EventToolUpdate:
		return rpc.ToolExecutionUpdateEvent{ToolCallID: e.ToolCallID, ToolName: e.ToolName, PartialResult: toWireResult(e.Partial)}
	case host.EventToolEnd:
		return rpc.ToolExecutionEndEvent{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Result: toWireResult(e.Result), IsError: e.IsError}
	default:
		return toWireLifecycleEvent(event)
	}
}

func toWireLifecycleEvent(event host.Event) rpc.SessionEvent {
	switch e := event.(type) {
	case host.EventAgentStart:
		return rpc.AgentStartEvent{}
	case host.EventAgentEnd:
		return rpc.AgentEndEvent{}
	case host.EventAgentSettled:
		return rpc.AgentSettledEvent{}
	case host.EventTurnStart:
		return rpc.TurnStartEvent{TurnIndex: e.TurnIndex}
	case host.EventTurnEnd:
		return rpc.TurnEndEvent{TurnIndex: e.TurnIndex}
	case host.EventQueue:
		return rpc.QueueUpdateEvent{Steering: e.Steering, FollowUp: e.FollowUp}
	case host.EventCompactionStart:
		return rpc.CompactionStartEvent{Reason: e.Reason}
	case host.EventCompactionEnd:
		out := rpc.CompactionEndEvent{Reason: e.Reason, Aborted: e.Aborted, ErrorMessage: e.ErrorMessage}
		if e.Result != nil {
			out.Result = &rpc.CompactionResult{Summary: e.Result.Summary, FirstKeptEntryID: e.Result.FirstKeptEntryID, TokensBefore: e.Result.TokensBefore}
		}
		return out
	case host.EventThinkingLevel:
		return rpc.ThinkingLevelChangedEvent{Level: e.Level}
	case host.EventSessionInfo:
		return rpc.SessionInfoEvent{Name: e.Name}
	default:
		return nil
	}
}

// toWireMessage maps a host message to its wire message.
func toWireMessage(message host.Message) rpc.SessionMessage {
	identity := rpc.MessageIdentity{MessageID: message.MessageID, EntryID: message.EntryID, Timestamp: message.Timestamp}
	content := toWireBlocks(message.Content)
	switch message.Role {
	case host.RoleUser:
		return rpc.UserMessage{MessageIdentity: identity, Content: content}
	case host.RoleAssistant:
		return rpc.AssistantMessage{MessageIdentity: identity, Content: content, Provider: message.Provider, Model: message.Model,
			Usage: toWireUsage(message.Usage), StopReason: message.StopReason, ErrorMessage: message.ErrorMessage, DurationMs: message.DurationMs}
	case host.RoleToolResult:
		return rpc.ToolResultMessage{MessageIdentity: identity, ToolCallID: message.ToolCallID, ToolName: message.ToolName,
			Content: content, Details: message.Details, IsError: message.IsError}
	case host.RoleCompactionSummary:
		return rpc.CompactionSummaryMessage{MessageIdentity: identity, Summary: message.Summary, TokensBefore: message.TokensBefore}
	default:
		return rpc.CustomMessage{MessageIdentity: identity, CustomType: message.CustomType, Content: content, Display: message.Display, Details: message.Details}
	}
}

func toWireBlocks(blocks []host.Block) []rpc.ContentBlock {
	out := make([]rpc.ContentBlock, 0, len(blocks))
	for _, block := range blocks {
		switch block.Kind {
		case host.BlockText:
			out = append(out, rpc.TextBlock{Text: block.Text})
		case host.BlockThinking:
			out = append(out, rpc.ThinkingBlock{Thinking: block.Thinking, Redacted: block.Redacted})
		case host.BlockToolCall:
			out = append(out, rpc.ToolCallBlock{ID: block.ID, Name: block.Name, Arguments: jsonOrEmpty(block.Arguments)})
		case host.BlockImage:
			out = append(out, rpc.ImageBlock{Data: block.Data, MimeType: block.MimeType})
		}
	}
	return out
}

func toWireResult(result host.ToolResult) rpc.ToolResult {
	return rpc.ToolResult{Content: toWireBlocks(result.Content), Details: result.Details}
}

func toWireUsage(usage *host.Usage) *rpc.Usage {
	if usage == nil {
		return nil
	}
	out := &rpc.Usage{Input: usage.Input, Output: usage.Output, CacheRead: usage.CacheRead, CacheWrite: usage.CacheWrite, TotalTokens: usage.TotalTokens}
	if usage.CostUSD > 0 {
		cost := usage.CostUSD
		out.CostUSD = &cost
	}
	return out
}

func jsonOrEmpty(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || !json.Valid(raw) {
		return json.RawMessage(`{}`)
	}
	return raw
}
