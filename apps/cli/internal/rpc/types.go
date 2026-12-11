package rpc

import "encoding/json"

// ---- file namespace ----

type FileReadParams struct {
	WorkspaceID string `json:"workspaceId"`
	Path        string `json:"path"`
}

type FileListParams struct {
	IncludeFreshness bool   `json:"includeFreshness,omitempty"`
	WorkspaceID      string `json:"workspaceId"`
	Path             string `json:"path,omitempty"`
	Recursive        bool   `json:"recursive,omitempty"`
}

type FileSearchParams struct {
	WorkspaceID        string `json:"workspaceId"`
	Query              string `json:"query"`
	Limit              int    `json:"limit,omitempty"`
	IncludeDirectories bool   `json:"includeDirectories,omitempty"`
}

type FileWriteParams struct {
	WorkspaceID string `json:"workspaceId"`
	Path        string `json:"path"`
	Content     string `json:"content"`
	Mode        uint32 `json:"mode,omitempty"`
	// IsNew refuses to replace a file that exists.
	IsNew bool `json:"isNew,omitempty"`
}

type FileDeleteParams struct {
	WorkspaceID string `json:"workspaceId"`
	Path        string `json:"path"`
	Recursive   bool   `json:"recursive,omitempty"`
}

type FileMoveParams struct {
	WorkspaceID string `json:"workspaceId"`
	FromPath    string `json:"fromPath"`
	ToPath      string `json:"toPath"`
}

type FileMkdirParams struct {
	WorkspaceID string `json:"workspaceId"`
	Path        string `json:"path"`
	Parents     bool   `json:"parents,omitempty"`
	Mode        uint32 `json:"mode,omitempty"`
}

// WorkspaceKey implements WorkspaceScoped for the workspace-scoped file params.
func (p FileReadParams) WorkspaceKey() string   { return p.WorkspaceID }
func (p FileSearchParams) WorkspaceKey() string { return p.WorkspaceID }
func (p FileWriteParams) WorkspaceKey() string  { return p.WorkspaceID }
func (p FileDeleteParams) WorkspaceKey() string { return p.WorkspaceID }
func (p FileMoveParams) WorkspaceKey() string   { return p.WorkspaceID }
func (p FileMkdirParams) WorkspaceKey() string  { return p.WorkspaceID }

// ---- git namespace ----

type GitStatusParams struct {
	WorkspaceID string `json:"workspaceId"`
}

type GitInspectParams struct {
	WorkspaceID string `json:"workspaceId"`
}

type GitInspectPathParams struct {
	Path string `json:"path"`
}

type GitPathsParams struct {
	WorkspaceID string   `json:"workspaceId"`
	Paths       []string `json:"paths"`
}

type GitCommitParams struct {
	WorkspaceID string `json:"workspaceId"`
	Message     string `json:"message"`
	Amend       bool   `json:"amend,omitempty"`
	Signoff     bool   `json:"signoff,omitempty"`
}

type GitTargetBranchParams struct {
	WorkspaceID  string `json:"workspaceId"`
	TargetBranch string `json:"targetBranch"`
}

type GitCommitDiffParams struct {
	WorkspaceID string `json:"workspaceId"`
	CommitHash  string `json:"commitHash"`
	Path        string `json:"path"`
}

type GitBranchDiffParams struct {
	WorkspaceID  string `json:"workspaceId"`
	TargetBranch string `json:"targetBranch"`
	Path         string `json:"path"`
}

type GitRenameBranchParams struct {
	WorkspaceID string `json:"workspaceId"`
	NextBranch  string `json:"nextBranch"`
}

type GitPrMergeParams struct {
	WorkspaceID  string `json:"workspaceId"`
	PrNumber     int    `json:"prNumber"`
	Method       string `json:"method,omitempty"`
	DeleteBranch bool   `json:"deleteBranch,omitempty"`
}

type GitPrCloseParams struct {
	WorkspaceID string `json:"workspaceId"`
	PrNumber    int    `json:"prNumber"`
}

// WorkspaceKey implements WorkspaceScoped for the workspace-scoped git params.
func (p GitStatusParams) WorkspaceKey() string       { return p.WorkspaceID }
func (p GitInspectParams) WorkspaceKey() string      { return p.WorkspaceID }
func (p GitPathsParams) WorkspaceKey() string        { return p.WorkspaceID }
func (p GitCommitParams) WorkspaceKey() string       { return p.WorkspaceID }
func (p GitTargetBranchParams) WorkspaceKey() string { return p.WorkspaceID }
func (p GitCommitDiffParams) WorkspaceKey() string   { return p.WorkspaceID }
func (p GitBranchDiffParams) WorkspaceKey() string   { return p.WorkspaceID }
func (p GitRenameBranchParams) WorkspaceKey() string { return p.WorkspaceID }
func (p GitPrMergeParams) WorkspaceKey() string      { return p.WorkspaceID }
func (p GitPrCloseParams) WorkspaceKey() string      { return p.WorkspaceID }

// WorkspaceScoped is implemented by params that name the workspace they act on.
type WorkspaceScoped interface{ WorkspaceKey() string }

// ---- workspace namespace ----

type WorkspaceHealthParams struct {
	WorkspaceID string `json:"workspaceId"`
}

type WorkspaceHealthResult struct {
	WorkspaceID string `json:"workspaceId"`
	State       string `json:"state"`
	Health      string `json:"health,omitempty"`
	Path        string `json:"path"`
	Error       string `json:"error,omitempty"`
}

// WorkspaceListPullRequestsParams selects the workspace whose recorded pull
// request history is returned.
type WorkspaceListPullRequestsParams struct {
	WorkspaceID string `json:"workspaceId"`
}

// WorkspacePullRequestOpenedParams says an agent of a workspace opened the
// pull request at URL, from the terminal tab or Yishan agent session given.
type WorkspacePullRequestOpenedParams struct {
	WorkspaceID     string `json:"workspaceId"`
	URL             string `json:"url"`
	OriginTabID     string `json:"originTabId,omitempty"`
	OriginSessionID string `json:"originSessionId,omitempty"`
}

// WorkspaceGetPullRequestParams selects the workspace whose pull request is
// returned.
type WorkspaceGetPullRequestParams struct {
	WorkspaceID string `json:"workspaceId"`
}

// WorkspaceReadPullRequestFeedbackParams selects a pull request whose open
// feedback is read for an agent. Reference is a pull request URL,
// owner/name#number, a number in the workspace's repository, or empty for the
// workspace's pull request; Focus is "reviews" (unresolved threads and
// requested changes) or "checks" (failed checks with the end of their logs).
type WorkspaceReadPullRequestFeedbackParams struct {
	WorkspaceID string `json:"workspaceId"`
	Reference   string `json:"reference,omitempty"`
	Focus       string `json:"focus"`
}

// ---- terminal namespace ----

// ---- memory namespace ----

type MemoryUpdateConfigParams struct {
	Model string `json:"model"`
}

// ---- project namespace ----

// ProjectCreateParams creates a project from a local checkout (LocalPath) or a
// repository URL. A LocalPath without git creates a folder project.
type ProjectCreateParams struct {
	Name           string `json:"name"`
	TaskPrefix     string `json:"taskPrefix"`
	RepoURL        string `json:"repoUrl,omitempty"`
	LocalPath      string `json:"localPath,omitempty"`
	ContextEnabled *bool  `json:"contextEnabled,omitempty"`
	Icon           string `json:"icon,omitempty"`
	Color          string `json:"color,omitempty"`
}

// ProjectCommandParam is one named project command on the wire.
type ProjectCommandParam struct {
	Name    string `json:"name"`
	Command string `json:"command"`
}

// ProjectUpdateParams changes project configuration; nil fields are kept.
// LocalPath moves this node's primary workspace.
type ProjectUpdateParams struct {
	ProjectID      string                 `json:"projectId"`
	LocalPath      *string                `json:"localPath,omitempty"`
	Name           *string                `json:"name,omitempty"`
	Icon           *string                `json:"icon,omitempty"`
	Color          *string                `json:"color,omitempty"`
	SetupScript    *string                `json:"setupScript,omitempty"`
	PostScript     *string                `json:"postScript,omitempty"`
	Commands       *[]ProjectCommandParam `json:"commands,omitempty"`
	ContextEnabled *bool                  `json:"contextEnabled,omitempty"`
	Hidden         *bool                  `json:"hidden,omitempty"`
}

// ProjectReorderParams sets the project order.
type ProjectReorderParams struct {
	ProjectIDs []string `json:"projectIds"`
}

// ProjectReorderWorkspacesParams sets the order of the listed workspaces
// within their project.
type ProjectReorderWorkspacesParams struct {
	WorkspaceIDs []string `json:"workspaceIds"`
}

// ProjectRefParams identifies one project (delete, ensureTaskPrefix, upgradeToGit).
type ProjectRefParams struct {
	ProjectID string `json:"projectId"`
}

// ProjectPromoteGitParams promotes a git-local project to a git project.
type ProjectPromoteGitParams struct {
	ProjectID string `json:"projectId"`
	RemoteURL string `json:"remoteUrl"`
}

// ---- automation namespace ----

// AutomationListParams lists the automations, optionally for one project.
type AutomationListParams struct {
	ProjectID string `json:"projectId,omitempty"`
}

// AutomationRefParams identifies one automation.
type AutomationRefParams struct {
	AutomationID string `json:"automationId"`
}

// AutomationSchedule is a schedule trigger's settings.
type AutomationSchedule struct {
	CronExpression string `json:"cronExpression"`
	// Timezone is an IANA zone; empty is UTC.
	Timezone string `json:"timezone,omitempty"`
	// CatchUp is what happens to occurrences missed while the daemon was
	// down: "none" (skip, the default) or "latest" (run the newest once).
	CatchUp string `json:"catchUp,omitempty"`
}

// AutomationTriggerFilters narrow the events of an event trigger; each source
// takes its own filters and refuses the others. Every list that has values
// must match.
type AutomationTriggerFilters struct {
	// HookIDs, for "webhook", are the webhooks that start the automation; it
	// needs at least one.
	HookIDs []string `json:"hookIds,omitempty"`
	// EventTypes, for "webhook", are the "type" values of the request body.
	EventTypes []string `json:"eventTypes,omitempty"`
	// Repos, for "github", are "owner/name". Without any, it is the project's
	// repository, which is also the only one that can match.
	Repos []string `json:"repos,omitempty"`
	// Labels, for "github", match when the pull request or issue has one of
	// them; for github.issue.labeled, the label that was added. Not for
	// github.ci.failed.
	Labels []string `json:"labels,omitempty"`
	// Branches, for "github", are the branches a run failed on; only for
	// github.ci.failed.
	Branches []string `json:"branches,omitempty"`
	// Senders, for "github", are GitHub logins. They narrow the sender
	// allowlist and never widen it.
	Senders []string `json:"senders,omitempty"`
}

// AutomationTriggerInput is a new automation's trigger. Source names the
// kind: "schedule", which needs Schedule, "webhook", which needs Filters, or
// "github", which needs Type.
type AutomationTriggerInput struct {
	Source string `json:"source"`
	// Type is the event type, such as "github.pr.opened"; the other sources
	// have only one, which can be left out.
	Type     string                    `json:"type,omitempty"`
	Schedule *AutomationSchedule       `json:"schedule,omitempty"`
	Filters  *AutomationTriggerFilters `json:"filters,omitempty"`
}

// AutomationAgentRun is an agent_run action's settings.
type AutomationAgentRun struct {
	AgentKind string `json:"agentKind,omitempty"`
	// Prompt may use event variables such as {{event.occurredAt}}.
	Prompt  string  `json:"prompt"`
	Model   *string `json:"model,omitempty"`
	Command *string `json:"command,omitempty"`
	// TimeoutSeconds bounds each run; zero or absent is the default.
	TimeoutSeconds int `json:"timeoutSeconds,omitempty"`
}

// AutomationDelegate is a delegate action's settings: create a workspace
// off SourceBranch and hand Prompt to an agent there.
type AutomationDelegate struct {
	AgentKind string `json:"agentKind,omitempty"`
	// Prompt may use event variables.
	Prompt string  `json:"prompt"`
	Model  *string `json:"model,omitempty"`
	// SourceBranch is the branch the workspace starts from; empty is "main".
	SourceBranch string `json:"sourceBranch,omitempty"`
}

// AutomationActionInput is a new automation's action. Kind names it:
// "agent_run" or "delegate"; its settings field is set.
type AutomationActionInput struct {
	Kind     string              `json:"kind"`
	AgentRun *AutomationAgentRun `json:"agentRun,omitempty"`
	Delegate *AutomationDelegate `json:"delegate,omitempty"`
}

// AutomationCreateParams creates an automation that runs on this daemon's
// node, in the primary workspace of project ProjectID.
type AutomationCreateParams struct {
	ProjectID string                 `json:"projectId"`
	NodeID    string                 `json:"nodeId,omitempty"`
	Name      string                 `json:"name"`
	Trigger   AutomationTriggerInput `json:"trigger"`
	Action    AutomationActionInput  `json:"action"`
}

// AutomationSchedulePatch changes a schedule trigger; nil fields are kept.
type AutomationSchedulePatch struct {
	CronExpression *string `json:"cronExpression,omitempty"`
	Timezone       *string `json:"timezone,omitempty"`
	CatchUp        *string `json:"catchUp,omitempty"`
}

// AutomationTriggerPatch changes the trigger's settings, not its kind.
// Filters replace the old ones.
type AutomationTriggerPatch struct {
	Schedule *AutomationSchedulePatch  `json:"schedule,omitempty"`
	Filters  *AutomationTriggerFilters `json:"filters,omitempty"`
}

// AutomationAgentRunPatch changes an agent_run action; nil fields are kept.
// Model and Command accept an explicit null to clear them.
type AutomationAgentRunPatch struct {
	AgentKind      *string          `json:"agentKind,omitempty"`
	Prompt         *string          `json:"prompt,omitempty"`
	Model          OptionalNullable `json:"model,omitempty"          ts:"string | null"`
	Command        OptionalNullable `json:"command,omitempty"        ts:"string | null"`
	TimeoutSeconds *int             `json:"timeoutSeconds,omitempty"`
}

// AutomationActionPatch changes the action. Kind changes its kind; the
// settings of delegate replace the old ones.
type AutomationActionPatch struct {
	Kind     *string                  `json:"kind,omitempty"`
	AgentRun *AutomationAgentRunPatch `json:"agentRun,omitempty"`
	Delegate *AutomationDelegate      `json:"delegate,omitempty"`
}

// AutomationUpdateParams changes an automation; nil fields are kept.
type AutomationUpdateParams struct {
	AutomationID string                  `json:"automationId"`
	NodeID       *string                 `json:"nodeId,omitempty"`
	Name         *string                 `json:"name,omitempty"`
	Trigger      *AutomationTriggerPatch `json:"trigger,omitempty"`
	Action       *AutomationActionPatch  `json:"action,omitempty"`
}

// AutomationSetStatusParams turns an automation on ("active") or off
// ("paused").
type AutomationSetStatusParams struct {
	AutomationID string `json:"automationId"`
	Status       string `json:"status"`
}

// AutomationListRunsParams lists an automation's recent runs or events.
type AutomationListRunsParams struct {
	AutomationID string `json:"automationId"`
	Limit        int    `json:"limit,omitempty"`
}

// AutomationTestParams replays a recent event to one automation.
type AutomationTestParams struct {
	AutomationID string `json:"automationId"`
	EventID      string `json:"eventId"`
}

// AutomationTriggerTypesParams takes nothing.
type AutomationTriggerTypesParams struct{}

// OptionalNullable distinguishes an absent field (Set false) from an explicit
// null (Set true, Value nil) and a value.
type OptionalNullable struct {
	Set   bool
	Value *string
}

// UnmarshalJSON records that the field was present.
func (field *OptionalNullable) UnmarshalJSON(data []byte) error {
	field.Set = true
	if string(data) == "null" {
		field.Value = nil
		return nil
	}
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	field.Value = &value
	return nil
}

// ---- system namespace ----

type SystemAgentListModelsParams struct {
	AgentKind    string `json:"agentKind"`
	ForceRefresh bool   `json:"forceRefresh,omitempty"`
}

// SystemRefreshParams optionally refreshes CLI detection instead of using its cache.
type SystemRefreshParams struct {
	Refresh bool `json:"refresh,omitempty"`
}

type SystemCLIToolInstallParams struct {
	ToolID string `json:"toolId"`
}

type SystemCLIToolUninstallParams struct {
	ToolID string `json:"toolId"`
}

// WorkspaceRenameParams sets one workspace's display name.
type WorkspaceRenameParams struct {
	WorkspaceID string `json:"workspaceId"`
	Name        string `json:"name"`
}
