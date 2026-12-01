package workspace

// Workspace create domain types: the runtime create request and its progress
// vocabulary. The provision engine (workspace/service) consumes these; the
// JSON-RPC layer converts its transport params into a CreateRequest.

// TaskRunConfig carries the optional agent task run attached to a workspace
// create.
type TaskRunConfig struct {
	AgentKind string `json:"agentKind"`
	Prompt    string `json:"prompt"`
	Model     string `json:"model,omitempty"`
}

// TaskRunResult is the outcome of starting a task run after workspace creation.
// The zero value means no task run was requested.
type TaskRunResult struct {
	Status    string
	SessionID string
	Title     string
}

// CreateCommand is the decoded workspace.create JSON-RPC request.
type CreateCommand struct {
	ID             string         `json:"id,omitempty"`
	LocalTaskID    string         `json:"localTaskId,omitempty"`
	OrganizationID string         `json:"organizationId,omitempty"`
	NodeID         string         `json:"nodeId,omitempty"`
	ProjectID      string         `json:"projectId,omitempty"`
	RepoKey        string         `json:"repoKey,omitempty"`
	WorkspaceName  string         `json:"workspaceName,omitempty"`
	SourcePath     string         `json:"sourcePath,omitempty"`
	TargetBranch   string         `json:"targetBranch,omitempty"`
	SourceBranch   string         `json:"sourceBranch,omitempty"`
	ContextEnabled bool           `json:"contextEnabled,omitempty"`
	SetupHook      string         `json:"setupHook,omitempty"`
	TaskRun        *TaskRunConfig `json:"taskRun,omitempty"`
	Kind           string         `json:"kind,omitempty"`
	Branch         string         `json:"branch,omitempty"`
}

// Registration describes the local workspace row to persist during creation.
type Registration struct {
	ID             string
	NodeID         string
	OrganizationID string
	ProjectID      string
	Kind           Kind
	Branch         string
	SourceBranch   string
	LocalPath      string
}

// CreateRequest is the domain-shaped workspace create command consumed by the
// provision engine.
type CreateRequest struct {
	ID             string         `json:"id"`
	OrganizationID string         `json:"organizationId,omitempty"`
	NodeID         string         `json:"nodeId,omitempty"`
	ProjectID      string         `json:"projectId,omitempty"`
	RepoKey        string         `json:"repoKey"`
	WorkspaceName  string         `json:"workspaceName"`
	SourcePath     string         `json:"sourcePath"`
	TargetBranch   string         `json:"targetBranch"`
	SourceBranch   string         `json:"sourceBranch"`
	ContextEnabled bool           `json:"contextEnabled,omitempty"`
	SetupHook      string         `json:"setupHook,omitempty"`
	TaskRun        *TaskRunConfig `json:"taskRun,omitempty"`
}

// CreateProgressStatus is the status of one create step or of the overall
// create (publishable as workspaceCreateProgress events).
type CreateProgressStatus string

const (
	CreateProgressPending   CreateProgressStatus = "pending"
	CreateProgressRunning   CreateProgressStatus = "running"
	CreateProgressCompleted CreateProgressStatus = "completed"
	CreateProgressFailed    CreateProgressStatus = "failed"
	CreateProgressSkipped   CreateProgressStatus = "skipped"
	CreateProgressWarning   CreateProgressStatus = "warning"
)

// CreateProgressEvent is one step's progress report.
type CreateProgressEvent struct {
	WorkspaceID string               `json:"workspaceId"`
	StepID      string               `json:"stepId"`
	Label       string               `json:"label"`
	Status      CreateProgressStatus `json:"status"`
	Message     string               `json:"message,omitempty"`
	CreatedAt   string               `json:"createdAt"`
}

// CreateProgressReporter receives step progress events.
type CreateProgressReporter func(CreateProgressEvent)

// CreatePlan is a prepared create: all state needed to execute a create
// request, produced by prepare and consumed by execute.
type CreatePlan struct {
	WorkspaceID    string
	LocalTaskID    string
	OrganizationID string
	ProjectID      string
	StartedEvent   StartedEvent
	LocalCreate    *CreateRequest
	Registration   *Registration
}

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
