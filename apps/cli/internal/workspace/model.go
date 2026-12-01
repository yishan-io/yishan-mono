package workspace

import "yishan/apps/cli/internal/git"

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
	ID              string                `json:"id"`
	Path            string                `json:"path"`
	OrgID           string                `json:"orgId,omitempty"`
	ProjectID       string                `json:"projectId,omitempty"`
	Kind            Kind                  `json:"kind"`
	State           State                 `json:"state"`
	Health          Health                `json:"health,omitempty"`
	SetupHookResult *HookResult           `json:"setupHookResult,omitempty"`
	PullRequest     *WorkspacePullRequest `json:"pullRequest,omitempty"`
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

type WorkspacePullRequest struct {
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
	Checks         []git.GitPullRequestCheck      `json:"checks,omitempty"`
	Deployments    []git.GitPullRequestDeployment `json:"deployments,omitempty"`
}
