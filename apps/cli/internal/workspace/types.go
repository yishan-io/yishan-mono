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
	// NULL) and represents a local folder rather than a project worktree.
	KindFolder Kind = "folder"
)

// Status is the workspace record lifecycle status, mirroring the api-service
// transition contract: provisioning → active → closed. A closed workspace whose
// worktree is not removed yet has an entry in the pending cleanups.
type Status string

const (
	StatusProvisioning Status = "provisioning"
	StatusActive       Status = "active"
	StatusClosed       Status = "closed"
)

// Record represents a persisted workspace, whether open or closed.
type Record struct {
	ID           string  `json:"id"`
	ProjectID    string  `json:"projectId"`
	NodeID       string  `json:"nodeId"`
	Kind         Kind    `json:"kind"`
	Status       Status  `json:"status"`
	Branch       *string `json:"branch,omitempty"`
	SourceBranch *string `json:"sourceBranch,omitempty"`
	LocalPath    string  `json:"localPath"`
	// State and Health are not persisted: list endpoints fill them from the
	// instance registry (Registry.ApplyRuntime) so the wire shape is stable.
	State  State   `json:"state"`
	Health *string `json:"health,omitempty"`
	Name   string  `json:"name"`
	// Icon and Color are a local folder's look; other workspaces leave them empty.
	Icon      string `json:"icon,omitempty"`
	Color     string `json:"color,omitempty"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

type Workspace struct {
	ID              string       `json:"id"`
	Path            string       `json:"path"`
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
	Number int `json:"number"`
	// NameWithOwner is the "owner/name" of the GitHub repository the pull
	// request belongs to; pull request numbers repeat across repositories.
	NameWithOwner  string `json:"nameWithOwner,omitempty"`
	Title          string `json:"title,omitempty"`
	URL            string `json:"url,omitempty"`
	Branch         string `json:"branch,omitempty"`
	BaseBranch     string `json:"baseBranch,omitempty"`
	GitHubState    string `json:"githubState,omitempty"`
	Status         string `json:"status,omitempty"`
	ReviewDecision string `json:"reviewDecision,omitempty"`
	IsDraft        bool   `json:"isDraft,omitempty"`
	Complete       bool   `json:"complete,omitempty"`
	UpdatedAt      string `json:"updatedAt,omitempty"`
	// HeadSHA is the head commit whose checks and deployments are reported.
	HeadSHA string `json:"headSha,omitempty"`
	// Mergeable is MERGEABLE, CONFLICTING or UNKNOWN.
	Mergeable string `json:"mergeable,omitempty"`
	// MergeStateStatus is GitHub's merge readiness (CLEAN, BEHIND, BLOCKED, DIRTY, ...).
	MergeStateStatus        string                         `json:"mergeStateStatus,omitempty"`
	UnresolvedReviewThreads int                            `json:"unresolvedReviewThreads,omitempty"`
	CommentCount            int                            `json:"commentCount,omitempty"`
	LatestReviews           []github.PullRequestReview     `json:"latestReviews,omitempty"`
	Checks                  []github.PullRequestCheck      `json:"checks,omitempty"`
	Deployments             []github.PullRequestDeployment `json:"deployments,omitempty"`
}

// State is the runtime state of an open workspace instance.
type State string

const (
	// StateActive is the normal running state.
	StateActive State = "active"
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

// ContextLinkName is the symlink created inside each worktree that points to
// the project's shared context directory.
func ContextLinkName() string { return config.ContextDirName() }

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
	// Icon and Color set a local folder's look; nil leaves them unchanged.
	Icon  *string
	Color *string
}

// PullRequestSource says why a workspace tracks a pull request.
type PullRequestSource string

const (
	// PullRequestSourceBranch is the pull request of the workspace's current branch.
	PullRequestSourceBranch PullRequestSource = "branch"
	// PullRequestSourceAgent is a pull request an agent registered after opening it.
	PullRequestSourceAgent PullRequestSource = "agent"
	// PullRequestSourceUser is a pull request the user added by hand.
	PullRequestSourceUser PullRequestSource = "user"
)

// TrackedPullRequest is a pull request a workspace tracks: its branch's, or
// one an agent or the user registered. PullRequest holds the last state read
// from GitHub; it has only NameWithOwner, Number and URL until the first read.
type TrackedPullRequest struct {
	PullRequest PullRequest       `json:"pullRequest"`
	Source      PullRequestSource `json:"source"`
	// OriginTabID is the terminal tab whose agent registered the pull request.
	OriginTabID string `json:"originTabId,omitempty"`
	// OriginSessionID is the agent session that registered it.
	OriginSessionID string `json:"originSessionId,omitempty"`
}

// GitHubStatus is why a workspace's pull requests cannot be read right now:
// Kind is gh-not-installed, not-logged-in, rate-limited, network or other.
// RetryAt (RFC 3339) is when a rate-limited read is tried again.
type GitHubStatus struct {
	Kind    string `json:"kind"`
	Message string `json:"message"`
	RetryAt string `json:"retryAt,omitempty"`
}

// PullRequestHistory is a read projection of a persisted PR observation.
// Metadata is the raw JSON snapshot recorded by the PR tracker. A pull request
// is tracked while both ResolvedAt and UntrackedAt are nil.
type PullRequestHistory struct {
	ID            string            `json:"id"`
	WorkspaceID   string            `json:"workspaceId"`
	NameWithOwner string            `json:"nameWithOwner"`
	PRID          string            `json:"prId"`
	Title         *string           `json:"title"`
	URL           *string           `json:"url"`
	Branch        *string           `json:"branch"`
	BaseBranch    *string           `json:"baseBranch"`
	State         string            `json:"state"`
	Metadata      *string           `json:"metadata"`
	Source        PullRequestSource `json:"source"`
	// OriginTabID is the terminal tab whose agent registered the pull request.
	OriginTabID *string `json:"originTabId"`
	// OriginSessionID is the Yishan agent session that registered it.
	OriginSessionID *string `json:"originSessionId"`
	DetectedAt      string  `json:"detectedAt"`
	ResolvedAt      *string `json:"resolvedAt"`
	UntrackedAt     *string `json:"untrackedAt"`
}

// IsTracked reports whether the pull request is still watched: neither
// resolved (merged, closed or replaced) nor removed by the user.
func (history PullRequestHistory) IsTracked() bool {
	return history.ResolvedAt == nil && history.UntrackedAt == nil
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

// CreateCommand is the decoded workspace.create JSON-RPC request. The source
// repository, setup script and context setting come from the project.
type CreateCommand struct {
	ID            string         `json:"id,omitempty"`
	LocalTaskID   string         `json:"localTaskId,omitempty"`
	ProjectID     string         `json:"projectId"`
	WorkspaceName string         `json:"workspaceName,omitempty"`
	Branch        string         `json:"branch"`
	SourceBranch  string         `json:"sourceBranch"`
	TaskRun       *TaskRunConfig `json:"taskRun,omitempty"`
}

// Registration describes the local workspace row to persist during creation.
type Registration struct {
	ID           string
	Name         string
	NodeID       string
	ProjectID    string
	Kind         Kind
	Branch       string
	SourceBranch string
	LocalPath    string
}

// CreateRequest is the domain-shaped workspace create command consumed by the
// provision engine.
type CreateRequest struct {
	ID             string         `json:"id"`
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
	WorkspaceID  string
	LocalTaskID  string
	ProjectID    string
	StartedEvent StartedEvent
	LocalCreate  *CreateRequest
	Registration *Registration
}

type StartedEvent struct {
	WorkspaceID   string `json:"workspaceId"`
	ProjectID     string `json:"projectId"`
	WorkspaceName string `json:"workspaceName"`
	SourceBranch  string `json:"sourceBranch"`
	Branch        string `json:"branch"`
	NodeID        string `json:"nodeId,omitempty"`
}

type FailedEvent struct {
	WorkspaceID string `json:"workspaceId"`
	Message     string `json:"message"`
}

// OpenRequest opens an existing worktree as a workspace instance.
type OpenRequest struct {
	ID              string `json:"id"`
	Path            string `json:"path"`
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
	WorkspaceID   string `json:"workspaceId"`
	RemoveBranch  bool   `json:"removeBranch,omitempty"`
	ForceWorktree bool   `json:"forceWorktree,omitempty"`
	ForceBranch   bool   `json:"forceBranch,omitempty"`
}

// CleanupFailedEvent reports a closed workspace whose cleanup failed. Without
// WillRetry its worktree is gone and only the branch remains.
type CleanupFailedEvent struct {
	WorkspaceID   string `json:"workspaceId"`
	WorkspaceName string `json:"workspaceName"`
	Message       string `json:"message"`
	WillRetry     bool   `json:"willRetry"`
}

// ProcessesLeftEvent reports the processes of a closed workspace that the
// daemon could not stop.
type ProcessesLeftEvent struct {
	WorkspaceID   string   `json:"workspaceId"`
	WorkspaceName string   `json:"workspaceName"`
	Errors        []string `json:"errors"`
}

// ClosePathRequest removes a worktree by its explicit path.
type ClosePathRequest struct {
	WorkspaceID   string
	Path          string
	Branch        string
	RemoveBranch  bool
	ForceWorktree bool
	ForceBranch   bool
}
