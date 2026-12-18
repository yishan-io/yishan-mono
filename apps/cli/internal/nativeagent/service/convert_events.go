package service

import (
	"encoding/json"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// toWireEvent maps a host event to its wire event; unknown events map to nil.
func toWireEvent(event conversation.Event) SessionEvent {
	switch e := event.(type) {
	case conversation.EventMessageStart:
		return MessageStartEvent{Message: toWireMessage(e.Message)}
	case conversation.EventMessageDelta:
		return MessageDeltaEvent{
			MessageID:    e.MessageID,
			ContentIndex: e.ContentIndex,
			Kind:         string(e.Kind),
			Phase:        string(e.Phase),
			Delta:        e.Delta,
			ToolCallID:   e.ToolCallID,
			ToolName:     e.ToolName,
		}
	case conversation.EventMessageEnd:
		return MessageEndEvent{Message: toWireMessage(e.Message)}
	case conversation.EventToolStart:
		return ToolExecutionStartEvent{ToolCallID: e.ToolCallID, ToolName: e.ToolName, Args: jsonOrEmpty(e.Args)}
	case conversation.EventToolUpdate:
		return ToolExecutionUpdateEvent{
			ToolCallID:    e.ToolCallID,
			ToolName:      e.ToolName,
			PartialResult: toWireResult(e.Partial),
		}
	case conversation.EventToolEnd:
		return ToolExecutionEndEvent{
			ToolCallID: e.ToolCallID,
			ToolName:   e.ToolName,
			Result:     toWireResult(e.Result),
			IsError:    e.IsError,
		}
	default:
		return toWireLifecycleEvent(event)
	}
}

func toWireLifecycleEvent(event conversation.Event) SessionEvent {
	switch e := event.(type) {
	case conversation.EventAgentStart:
		return AgentStartEvent{}
	case conversation.EventAgentEnd:
		return AgentEndEvent{}
	case conversation.EventAgentSettled:
		return AgentSettledEvent{}
	case conversation.EventTurnStart:
		return TurnStartEvent{TurnIndex: e.TurnIndex}
	case conversation.EventTurnEnd:
		return TurnEndEvent{TurnIndex: e.TurnIndex}
	case conversation.EventQueue:
		return QueueUpdateEvent{Steering: e.Steering, FollowUp: e.FollowUp}
	case conversation.EventCompactionStart:
		return CompactionStartEvent{Reason: e.Reason}
	case conversation.EventCompactionEnd:
		out := CompactionEndEvent{Reason: e.Reason, Aborted: e.Aborted, ErrorMessage: e.ErrorMessage}
		if e.Result != nil {
			out.Result = &CompactionResult{
				Summary:          e.Result.Summary,
				FirstKeptEntryID: e.Result.FirstKeptEntryID,
				TokensBefore:     e.Result.TokensBefore,
			}
		}
		return out
	case conversation.EventThinkingLevel:
		return ThinkingLevelChangedEvent{Level: e.Level}
	case conversation.EventSessionInfo:
		return SessionInfoEvent{Name: e.Name}
	case conversation.EventPermissionMode:
		return PermissionModeChangedEvent{Mode: e.Mode}
	case conversation.EventSubagentStarted:
		return SubagentStartedEvent{
			RunID: e.RunID, ChildSessionID: e.ChildSessionID, Role: e.Role, Background: e.Background,
			Status: "running", Prompt: e.Prompt, ToolCallID: e.ToolCallID,
		}
	case conversation.EventSubagentFinished:
		out := SubagentFinishedEvent{
			RunID: e.RunID, ChildSessionID: e.ChildSessionID, Role: e.Role, Status: e.Status, Summary: e.Summary,
		}
		if e.TotalTokens > 0 {
			out.Usage = &Usage{TotalTokens: e.TotalTokens}
		}
		return out
	case conversation.EventBackgroundCommand:
		return BackgroundCommandEvent{BackgroundCommand{
			TaskID: e.TaskID, ToolCallID: e.ToolCallID, Description: e.Description,
			Status: e.Status, Summary: e.Summary,
		}}
	case conversation.EventPromptSuggestion:
		return PromptSuggestionEvent{Suggestion: e.Text}
	default:
		return nil
	}
}

// toWireMessage maps a host message to its wire message.
func toWireMessage(message conversation.Message) SessionMessage {
	identity := MessageIdentity{MessageID: message.MessageID, EntryID: message.EntryID, Timestamp: message.Timestamp}
	content := toWireBlocks(message.Content)
	switch message.Role {
	case conversation.RoleUser:
		return UserMessage{MessageIdentity: identity, Content: content}
	case conversation.RoleAssistant:
		return AssistantMessage{
			MessageIdentity: identity,
			Content:         content,
			Provider:        message.Provider,
			Model:           message.Model,
			Usage: toWireUsage(
				message.Usage,
			),
			StopReason:   message.StopReason,
			ErrorMessage: message.ErrorMessage,
			DurationMs:   message.DurationMs,
		}
	case conversation.RoleToolResult:
		return ToolResultMessage{MessageIdentity: identity, ToolCallID: message.ToolCallID, ToolName: message.ToolName,
			Content: content, Details: message.Details, IsError: message.IsError}
	case conversation.RoleCompactionSummary:
		return CompactionSummaryMessage{
			MessageIdentity: identity,
			Summary:         message.Summary,
			TokensBefore:    message.TokensBefore,
		}
	default:
		return CustomMessage{
			MessageIdentity: identity,
			CustomType:      message.CustomType,
			Content:         content,
			Display:         message.Display,
			Details:         message.Details,
		}
	}
}

func toWireBlocks(blocks []conversation.Block) []ContentBlock {
	out := make([]ContentBlock, 0, len(blocks))
	for _, block := range blocks {
		switch block.Kind {
		case conversation.BlockText:
			out = append(out, TextBlock{Text: block.Text})
		case conversation.BlockThinking:
			out = append(out, ThinkingBlock{Thinking: block.Thinking, Redacted: block.Redacted})
		case conversation.BlockToolCall:
			out = append(out, ToolCallBlock{ID: block.ID, Name: block.Name, Arguments: jsonOrEmpty(block.Arguments)})
		case conversation.BlockImage:
			out = append(out, ImageBlock{Data: block.Data, MimeType: block.MimeType})
		}
	}
	return out
}

func toWireResult(result conversation.ToolResult) ToolResult {
	return ToolResult{Content: toWireBlocks(result.Content), Details: result.Details}
}

func toWireUsage(usage *conversation.Usage) *Usage {
	if usage == nil {
		return nil
	}
	out := &Usage{
		Input:       usage.Input,
		Output:      usage.Output,
		CacheRead:   usage.CacheRead,
		CacheWrite:  usage.CacheWrite,
		TotalTokens: usage.TotalTokens,
	}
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
