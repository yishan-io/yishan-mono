package analytics

import "time"

// ─── Token Usage ────────────────────────────────────────────────────────────────

// OverviewTokenUsageSeriesItem is one bucket in a token usage time series.
type OverviewTokenUsageSeriesItem struct {
	BucketStartUtc    string  `json:"bucketStartUtc"`
	TotalTokens       int64   `json:"totalTokens"`
	InputTokens       int64   `json:"inputTokens"`
	OutputTokens      int64   `json:"outputTokens"`
	CachedInputTokens int64   `json:"cachedInputTokens"`
	CachedWriteTokens int64   `json:"cachedWriteTokens"`
	TurnCount         int64   `json:"turnCount"`
	ToolCallCount     int64   `json:"toolCallCount"`
	TotalCostUSD      float64 `json:"totalCostUsd"`
}

// OverviewTokenUsageResult is the full token usage chart response.
type OverviewTokenUsageResult struct {
	Series           []OverviewTokenUsageSeriesItem `json:"series"`
	CachedTotal      int64                          `json:"cachedTotal"`
	CachedWriteTotal int64                          `json:"cachedWriteTotal"`
	UncachedTotal    int64                          `json:"uncachedTotal"`
	GrandTotal       int64                          `json:"grandTotal"`
	TurnTotal        int64                          `json:"turnTotal"`
	ToolCallTotal    int64                          `json:"toolCallTotal"`
	TotalCostUSD     float64                        `json:"totalCostUsd"`
}

// ─── Model Breakdown ────────────────────────────────────────────────────────────

// OverviewModelBreakdownItem is one model in the model breakdown.
type OverviewModelBreakdownItem struct {
	ModelNormalized string  `json:"modelNormalized"`
	AgentKind       string  `json:"agentKind"`
	TotalTokens     int64   `json:"totalTokens"`
	InputTokens     int64   `json:"inputTokens"`
	OutputTokens    int64   `json:"outputTokens"`
	TotalCostUSD    float64 `json:"totalCostUsd"`
	Percentage      float64 `json:"percentage"`
}

// OverviewModelBreakdownResult is the model breakdown response.
type OverviewModelBreakdownResult struct {
	Models []OverviewModelBreakdownItem `json:"models"`
}

// ─── Query Filter ───────────────────────────────────────────────────────────────

// OverviewGranularity is the token-usage series bucket size.
type OverviewGranularity string

const (
	OverviewGranularityHour OverviewGranularity = "hour"
	OverviewGranularityDay  OverviewGranularity = "day"
	OverviewGranularityWeek OverviewGranularity = "week"
)

// OverviewFilter scopes every Overview aggregate. Since/Until bound usage
// buckets and closed-workspace close times (inclusive). ProjectID is a project
// ID; empty means every project.
type OverviewFilter struct {
	Since     time.Time
	Until     time.Time
	ProjectID string
}

// ─── Workspace Insights ─────────────────────────────────────────────────────────

// OverviewClosedWorkspaceItem is one closed workspace in the insights list.
type OverviewClosedWorkspaceItem struct {
	ID            string  `json:"id"`
	ProjectID     string  `json:"projectId"`
	ProjectName   string  `json:"projectName"`
	Branch        *string `json:"branch"`
	CreatedAt     string  `json:"createdAt"`
	ClosedAt      string  `json:"closedAt"`
	LifetimeHours float64 `json:"lifetimeHours"`
	TotalTokens   int64   `json:"totalTokens"`
	TotalCostUSD  float64 `json:"totalCostUsd"`
}

// OverviewPrimaryWorkspaceItem is one primary workspace in the insights list.
type OverviewPrimaryWorkspaceItem struct {
	ID           string  `json:"id"`
	ProjectID    string  `json:"projectId"`
	ProjectName  string  `json:"projectName"`
	Branch       *string `json:"branch"`
	CreatedAt    string  `json:"createdAt"`
	TotalTokens  int64   `json:"totalTokens"`
	TotalCostUSD float64 `json:"totalCostUsd"`
}

// OverviewWorkspaceInsightsResult is the workspace insights response.
type OverviewWorkspaceInsightsResult struct {
	ClosedWorkspaceCount   int                            `json:"closedWorkspaceCount"`
	AverageLifetimeHours   *float64                       `json:"averageLifetimeHours"`
	LastClosedWorkspaces   []OverviewClosedWorkspaceItem  `json:"lastClosedWorkspaces"`
	PrimaryWorkspaceCount  int                            `json:"primaryWorkspaceCount"`
	PrimaryWorkspaceTokens int64                          `json:"primaryWorkspaceTokens"`
	TopPrimaryWorkspaces   []OverviewPrimaryWorkspaceItem `json:"topPrimaryWorkspaces"`
}

// ─── Projects ───────────────────────────────────────────────────────────────────

// OverviewProjectsResult lists the projects with usage in range.
type OverviewProjectsResult struct {
	ProjectIDs []string `json:"projectIds"`
}

// ─── Memory Usage ───────────────────────────────────────────────────────────────

// OverviewMemoryBucket is one agent's memory use in one UTC day, or one UTC
// week from Monday. Sums, not averages: the desktop divides by Sessions or
// Renders. Agent is "ys", "claude", or "extraction" for the saves of
// extraction passes.
type OverviewMemoryBucket struct {
	BucketStartUtc string `json:"bucketStartUtc"`
	Agent          string `json:"agent"`
	// Renders counts session starts (a Claude resume, clear or compact is a
	// start too); Sessions the distinct sessions among them.
	Renders        int64 `json:"renders"`
	Sessions       int64 `json:"sessions"`
	InjectedTokens int64 `json:"injectedTokens"`
	PinnedTokens   int64 `json:"pinnedTokens"`
	UserTokens     int64 `json:"userTokens"`
	ProjectTokens  int64 `json:"projectTokens"`
	EntriesShown   int64 `json:"entriesShown"`
	EntriesOmitted int64 `json:"entriesOmitted"`
	// Searches counts memory_search calls; ZeroHitSearches those that found
	// nothing, SearchesThenRead those a memory_read followed in the session.
	Searches         int64 `json:"searches"`
	ZeroHitSearches  int64 `json:"zeroHitSearches"`
	SearchesThenRead int64 `json:"searchesThenRead"`
	Reads            int64 `json:"reads"`
	// Saves counts saved entries: one per memory_save, and what each
	// extraction pass saved.
	Saves       int64 `json:"saves"`
	FailedCalls int64 `json:"failedCalls"`
}

// OverviewMemoryUsageResult is the memory usage response, ordered by bucket
// and agent.
type OverviewMemoryUsageResult struct {
	Buckets []OverviewMemoryBucket `json:"buckets"`
}
