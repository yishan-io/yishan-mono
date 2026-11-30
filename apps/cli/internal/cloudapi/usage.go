package cloudapi

// Token-usage endpoints and their row DTOs.

type TokenUsageHourlyRowInput struct {
	ProjectID             string `json:"projectId"`
	WorkspaceID           string `json:"workspaceId"`
	WorkspacePath         string `json:"workspacePath"`
	AgentKind             string `json:"agentKind"`
	Model                 string `json:"model"`
	ModelNormalized       string `json:"modelNormalized"`
	BucketStartHourUTC    string `json:"bucketStartHourUtc"`
	InputTokens           int64  `json:"inputTokens"`
	OutputTokens          int64  `json:"outputTokens"`
	CachedInputTokens     int64  `json:"cachedInputTokens"`
	CachedWriteTokens     int64  `json:"cachedWriteTokens"`
	ReasoningTokens       int64  `json:"reasoningTokens"`
	TotalTokens           int64  `json:"totalTokens"`
	TotalCostMicrosUSD    int64  `json:"totalCostMicrosUsd"`
	CostSource            string `json:"costSource"`
	EventCount            int64  `json:"eventCount"`
	SessionCount          int64  `json:"sessionCount"`
	TurnCount             int64  `json:"turnCount"`
	ToolCallCount         int64  `json:"toolCallCount"`
	AttributionConfidence string `json:"attributionConfidence"`
	IngestedAt            string `json:"ingestedAt"`
	RunID                 string `json:"runId"`
}

func (c *Client) UpsertTokenUsageHourly(orgID string, rows []TokenUsageHourlyRowInput) (OKResponse, error) {
	var response OKResponse
	payload := map[string]any{"rows": rows}
	err := c.DoDecode("POST", "/orgs/"+orgID+"/token-usage/hourly", payload, &response)
	return response, err
}
