package application

type StartedEvent struct {
	WorkspaceID    string `json:"workspaceId"`
	OrganizationID string `json:"organizationId"`
	ProjectID      string `json:"projectId"`
	WorkspaceName  string `json:"workspaceName"`
	SourceBranch   string `json:"sourceBranch"`
	Branch         string `json:"branch"`
	NodeID         string `json:"nodeId,omitempty"`
}

type FailedEvent struct {
	WorkspaceID string `json:"workspaceId"`
	Message     string `json:"message"`
}
