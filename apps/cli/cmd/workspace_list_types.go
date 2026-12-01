package cmd

type localWorkspaceSummary struct {
	ID             string `json:"id"`
	OrganizationID string `json:"organizationId"`
	ProjectID      string `json:"projectId"`
	UserID         string `json:"userId"`
	NodeID         string `json:"nodeId"`
	Kind           string `json:"kind"`
	Status         string `json:"status"`
	Branch         string `json:"branch"`
	SourceBranch   string `json:"sourceBranch"`
	LocalPath      string `json:"localPath"`
	CreatedAt      string `json:"createdAt"`
	UpdatedAt      string `json:"updatedAt"`
}

type localWorkspaceList struct {
	Workspaces []localWorkspaceSummary `json:"workspaces"`
}
