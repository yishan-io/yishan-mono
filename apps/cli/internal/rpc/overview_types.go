package rpc

const (
	MethodOverviewTokenUsage        = "overview.tokenUsage"
	MethodOverviewModelBreakdown    = "overview.modelBreakdown"
	MethodOverviewWorkspaceInsights = "overview.workspaceInsights"
	MethodOverviewProjects          = "overview.projects"
)

// OverviewQueryParams scopes a local Overview aggregate. Range is one of
// 7d|30d|90d. ProjectID is a project ID or a local folder's workspace ID; empty
// means every project and folder recorded on this device.
type OverviewQueryParams struct {
	Range     string `json:"range"`
	ProjectID string `json:"projectId,omitempty"`
}

// OverviewTokenUsageParams adds the series bucket size (hour|day, default day).
type OverviewTokenUsageParams struct {
	OverviewQueryParams
	Granularity string `json:"granularity,omitempty"`
}
