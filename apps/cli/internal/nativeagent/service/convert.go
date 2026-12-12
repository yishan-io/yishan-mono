package service

import (
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/sidequestion"
)

func toModelInfo(model provider.ModelInfo) ModelInfo {
	return ModelInfo{
		Provider: model.Provider, ID: model.ID, Name: model.Name,
		ContextWindow: model.ContextWindow, MaxOutputTokens: model.MaxOutputTokens,
		Reasoning: model.Reasoning, SupportsImages: model.SupportsImages,
		Custom: model.Custom, ProviderName: model.ProviderName,
	}
}

func toCompactionResult(result conversation.CompactionResult) CompactionResult {
	return CompactionResult{
		Summary: result.Summary, FirstKeptEntryID: result.FirstKeptEntryID, TokensBefore: result.TokensBefore,
	}
}

// ysUnsupported are the calls a Yishan agent's session does not serve yet.
var ysUnsupported = []string{sidequestion.MethodAsk}

func toSnapshot(id string, state session.State) SessionSnapshot {
	snapshot := SessionSnapshot{
		Unsupported: ysUnsupported,
		Protocol:    AgentSessionProtocol, SessionID: id, Agent: AgentYs,
		CWD: state.CWD, Name: state.Name, SessionFile: state.SessionFile,
		ThinkingLevel: state.ThinkingLevel, IsStreaming: state.IsStreaming,
		Queue: PromptQueue{Steering: state.Steering, FollowUp: state.FollowUp},
	}
	if state.Model != nil {
		model := toModelInfo(*state.Model)
		snapshot.Model = &model
	}
	return snapshot
}

func toStats(stats session.Stats) SessionStats {
	out := SessionStats{
		Messages:          stats.Messages,
		UserMessages:      stats.UserMessages,
		AssistantMessages: stats.AssistantMessages,
		ToolCalls:         stats.ToolCalls,
		Tokens: Usage{
			Input:       stats.Input,
			Output:      stats.Output,
			CacheRead:   stats.CacheRead,
			CacheWrite:  stats.CacheWrite,
			TotalTokens: stats.TotalTokens,
		},
		ContextWindowUsed: stats.ContextTokens,
	}
	if stats.CostUSD > 0 {
		cost := stats.CostUSD
		out.Tokens.CostUSD = &cost
	}
	return out
}

func toSummary(summary history.SessionSummary) AgentSessionSummary {
	return AgentSessionSummary{
		SessionID: summary.SessionID, Timestamp: summary.Timestamp.UnixMilli(), Name: summary.Name,
		PreviewText: summary.PreviewText, Model: summary.Model, CWD: summary.CWD, Agent: AgentYs,
	}
}

func toProvider(provider provider.Provider) AgentProviderInfo {
	return AgentProviderInfo{Provider: provider.ID, Configured: provider.Configured, Type: provider.Type,
		OAuth: provider.OAuth, Subscription: provider.Subscription, Custom: provider.Custom}
}

// toDelivery maps the wire delivery; empty and "auto" are the default.
func toDelivery(delivery string) (session.Delivery, bool) {
	switch delivery {
	case "", "auto":
		return session.DeliveryAuto, true
	case "steer":
		return session.DeliverySteer, true
	case "followUp":
		return session.DeliveryFollowUp, true
	default:
		return "", false
	}
}
