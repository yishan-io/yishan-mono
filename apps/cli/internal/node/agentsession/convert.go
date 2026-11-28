package agentsession

import (
	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

func toModelInfo(model provider.ModelInfo) rpc.ModelInfo {
	return rpc.ModelInfo{
		Provider: model.Provider, ID: model.ID, Name: model.Name,
		ContextWindow: model.ContextWindow, MaxOutputTokens: model.MaxOutputTokens,
		Reasoning: model.Reasoning, SupportsImages: model.SupportsImages,
	}
}

func toSnapshot(id string, state session.State) rpc.SessionSnapshot {
	snapshot := rpc.SessionSnapshot{
		Protocol: rpc.AgentSessionProtocol, SessionID: id,
		CWD: state.CWD, Name: state.Name, SessionFile: state.SessionFile,
		ThinkingLevel: state.ThinkingLevel, IsStreaming: state.IsStreaming,
		Queue: rpc.PromptQueue{Steering: state.Steering, FollowUp: state.FollowUp},
	}
	if state.Model != nil {
		model := toModelInfo(*state.Model)
		snapshot.Model = &model
	}
	return snapshot
}

func toStats(stats session.Stats) rpc.SessionStats {
	out := rpc.SessionStats{
		Messages: stats.Messages, UserMessages: stats.UserMessages, AssistantMessages: stats.AssistantMessages, ToolCalls: stats.ToolCalls,
		Tokens:            rpc.Usage{Input: stats.Input, Output: stats.Output, CacheRead: stats.CacheRead, CacheWrite: stats.CacheWrite, TotalTokens: stats.TotalTokens},
		ContextWindowUsed: stats.ContextTokens,
	}
	if stats.CostUSD > 0 {
		cost := stats.CostUSD
		out.Tokens.CostUSD = &cost
	}
	return out
}

func toSummary(summary history.SessionSummary) rpc.AgentSessionSummary {
	return rpc.AgentSessionSummary{
		SessionID: summary.SessionID, Timestamp: summary.Timestamp.UnixMilli(), Name: summary.Name,
		PreviewText: summary.PreviewText, Model: summary.Model, CWD: summary.CWD,
	}
}

func toProvider(provider provider.Provider) rpc.AgentProviderInfo {
	return rpc.AgentProviderInfo{Provider: provider.ID, Configured: provider.Configured, Type: provider.Type,
		OAuth: provider.OAuth, Subscription: provider.Subscription}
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
