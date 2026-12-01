package workspace

import (
	"errors"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/platform/config"
)

// Kind distinguishes workspace record kinds. The values originate from the
// api-service schema.
type Kind string

const (
	KindPrimary  Kind = "primary"
	KindWorktree Kind = "worktree"
	// KindFolder marks a workspace that lives only in the daemon DB (project_id
	// NULL, organization_id NULL) and represents a local folder rather than a
	// remote project worktree.
	KindFolder Kind = "folder"
)

// Status is the workspace record lifecycle status, mirroring the api-service
// transition contract: provisioning → active → closing → closed, with
// closing → active as the failed-teardown revert.
type Status string

const (
	StatusProvisioning Status = "provisioning"
	StatusActive       Status = "active"
	StatusClosing      Status = "closing"
	StatusClosed       Status = "closed"
)

// Record represents a persisted workspace, whether open or closed.
type Record struct {
	ID             string  `json:"id"`
	OrganizationID string  `json:"organizationId"`
	ProjectID      string  `json:"projectId"`
	NodeID         string  `json:"nodeId"`
	Kind           Kind    `json:"kind"`
	Status         Status  `json:"status"`
	Branch         *string `json:"branch,omitempty"`
	SourceBranch   *string `json:"sourceBranch,omitempty"`
	LocalPath      string  `json:"localPath"`
	// State and Health are not persisted: list endpoints fill them from the
	// instance registry (Registry.ApplyRuntime) so the wire shape is stable.
	State     State   `json:"state"`
	Health    *string `json:"health,omitempty"`
	Name      *string `json:"name,omitempty"`
	CreatedAt string  `json:"createdAt"`
	UpdatedAt string  `json:"updatedAt"`
}

type Workspace struct {
	ID              string       `json:"id"`
	Path            string       `json:"path"`
	OrgID           string       `json:"orgId,omitempty"`
	ProjectID       string       `json:"projectId,omitempty"`
	Kind            Kind         `json:"kind"`
	State           State        `json:"state"`
	Health          Health       `json:"health,omitempty"`
	SetupHookResult *HookResult  `json:"setupHookResult,omitempty"`
	PullRequest     *PullRequest `json:"pullRequest,omitempty"`
}

// HookResult captures the outcome of a lifecycle hook execution.
type HookResult struct {
	// Skipped is true when no command was configured and the hook was not run.
	Skipped bool `json:"skipped"`

	// ExitCode is the process exit code. Zero indicates success.
	ExitCode int `json:"exitCode"`

	// Stdout captured from the hook process.
	Stdout string `json:"stdout"`

	// Stderr captured from the hook process.
	Stderr string `json:"stderr"`

	// Error is a human-readable description of any failure (timeout, exec
	// error, non-zero exit). Empty on success or skip.
	Error string `json:"error,omitempty"`
}

type PullRequest struct {
	Number         int                            `json:"number"`
	Title          string                         `json:"title,omitempty"`
	URL            string                         `json:"url,omitempty"`
	Branch         string                         `json:"branch,omitempty"`
	BaseBranch     string                         `json:"baseBranch,omitempty"`
	GitHubState    string                         `json:"githubState,omitempty"`
	Status         string                         `json:"status,omitempty"`
	ReviewDecision string                         `json:"reviewDecision,omitempty"`
	IsDraft        bool                           `json:"isDraft,omitempty"`
	Complete       bool                           `json:"complete,omitempty"`
	UpdatedAt      string                         `json:"updatedAt,omitempty"`
	Checks         []github.PullRequestCheck      `json:"checks,omitempty"`
	Deployments    []github.PullRequestDeployment `json:"deployments,omitempty"`
}

// State is the runtime state of an open workspace instance.
type State string

const (
	// StateActive is the normal running state.
	StateActive State = "active"
	// StateClosing marks a workspace whose close/teardown is in flight.
	// A failed teardown leaves the instance in this state.
	StateClosing State = "closing"
	// StateError marks a workspace whose worktree is unusable (missing path,
	// not a worktree); the UI offers close-only for it.
	StateError State = "error"
)

// Health is the health detail of a workspace instance. The empty value means
// healthy.
type Health string

const (
	// HealthOK means the instance is healthy (no detail).
	HealthOK Health = ""
	// HealthPathMissing means the worktree path does not exist.
	HealthPathMissing Health = "path-missing"
	// HealthNotWorktree means the path exists but is not a git worktree.
	HealthNotWorktree Health = "not-worktree"
)

// ContextLinkName is the symlink directory created inside each worktree that
// points to the shared .my-context directory.
const ContextLinkName = config.ContextDirName

// ErrNotFound is returned by store operations when the
// persisted row does not exist.
var ErrNotFound = errors.New("workspace not found")

// RecordUpdate carries the mutable fields of a persisted workspace.
type RecordUpdate struct {
	Status    *Status
	LocalPath *string
	Branch    *string
	// Name is the user-chosen display name; nil leaves it unchanged.
	Name *string
}

// PullRequestHistory is a read projection of a persisted PR observation.
// Metadata is the raw JSON snapshot recorded by the PR tracker.
type PullRequestHistory struct {
	ID             string  `json:"id"`
	WorkspaceID    string  `json:"workspaceId"`
	OrganizationID string  `json:"organizationId"`
	PRID           string  `json:"prId"`
	Title          *string `json:"title"`
	URL            *string `json:"url"`
	Branch         *string `json:"branch"`
	BaseBranch     *string `json:"baseBranch"`
	State          string  `json:"state"`
	Metadata       *string `json:"metadata"`
	DetectedAt     string  `json:"detectedAt"`
	ResolvedAt     *string `json:"resolvedAt"`
}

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

// OpenRequest opens an existing worktree as a workspace instance.
type OpenRequest struct {
	ID              string `json:"id"`
	Path            string `json:"path"`
	OrgID           string `json:"orgId,omitempty"`
	ProjectID       string `json:"projectId,omitempty"`
	PRAlreadyMerged bool   `json:"prAlreadyMerged,omitempty"`
	Kind            Kind   `json:"kind,omitempty"`
}

// RefreshPullRequestRequest targets a workspace by id or worktree path for a
// pull-request refresh.
type RefreshPullRequestRequest struct {
	WorkspaceID string `json:"workspaceId,omitempty"`
	Path        string `json:"path,omitempty"`
}

// CloseCommand is the decoded workspace.close JSON-RPC request.
type CloseCommand struct {
	WorkspaceID    string `json:"workspaceId"`
	OrganizationID string `json:"organizationId,omitempty"`
	ProjectID      string `json:"projectId,omitempty"`
	Branch         string `json:"branch,omitempty"`
	WorktreePath   string `json:"worktreePath,omitempty"`
	RemoveBranch   bool   `json:"removeBranch,omitempty"`
	ForceWorktree  bool   `json:"forceWorktree,omitempty"`
	ForceBranch    bool   `json:"forceBranch,omitempty"`
	PostHook       string `json:"postHook,omitempty"`
}

// ClosePathRequest closes a workspace by id and explicit path (used by the
// relay executor and the create-rollback cleanup).
type ClosePathRequest struct {
	WorkspaceID   string
	Path          string
	Branch        string
	RemoveBranch  bool
	ForceWorktree bool
	ForceBranch   bool
	PostHook      string
}

// CloseResult captures the outcome of a workspace close operation, including
// any post-hook execution result.
type CloseResult struct {
	// WorktreeRemoved marks the irreversible point: runtime/worktree are gone even if branch deletion fails.
	WorktreeRemoved       bool        `json:"-"`
	PostHookResult        *HookResult `json:"postHookResult,omitempty"`
	TerminalCleanupErrors []string    `json:"terminalCleanupErrors,omitempty"`
}
