package rpc

const (
	MethodOverviewTokenUsage        = "overview.tokenUsage"
	MethodOverviewModelBreakdown    = "overview.modelBreakdown"
	MethodOverviewWorkspaceInsights = "overview.workspaceInsights"
)

// OverviewQueryParams scopes a local Overview aggregate. Range is one of
// 7d|30d|90d. An empty projectId means every project recorded on this device.
type OverviewQueryParams struct {
	Range     string `json:"range"`
	ProjectID string `json:"projectId,omitempty"`
}

// OverviewTokenUsageParams adds the series bucket size (hour|day, default day).
type OverviewTokenUsageParams struct {
	OverviewQueryParams
	Granularity string `json:"granularity,omitempty"`
}
