package service

// ---- subagents ----

// SubagentRun is one subagent run of a session, as its records tell it.
// Status is "queued", "running", "completed", "failed" or "cancelled".
type SubagentRun struct {
	RunID          string `json:"runId"`
	ChildSessionID string `json:"childSessionId"`
	Role           string `json:"role"`
	Prompt         string `json:"prompt"`
	Background     bool   `json:"background"`
	// ToolCallID is the Agent tool call that started the run; empty for one
	// the user started.
	ToolCallID string `json:"toolCallId,omitempty"`
	Status     string `json:"status"`
	Cause      string `json:"cause,omitempty"`
	Summary    string `json:"summary,omitempty"`
	Usage      *Usage `json:"usage,omitempty"`
	// StartedAt and FinishedAt are Unix milliseconds; FinishedAt is 0 while
	// the run is not over.
	StartedAt  int64 `json:"startedAt"`
	FinishedAt int64 `json:"finishedAt,omitempty"`
}

type AgentSessionStartSubagentParams struct {
	// SessionID is the parent session.
	SessionID string `json:"sessionId"`
	Role      string `json:"role"`
	Prompt    string `json:"prompt"`
}

type AgentSessionStartSubagentResult struct {
	RunID          string `json:"runId"`
	ChildSessionID string `json:"childSessionId"`
}

// AgentSessionContinueSubagentParams gives the subagent of the parent
// SessionID's finished run RunID a follow-up task.
type AgentSessionContinueSubagentParams struct {
	SessionID string `json:"sessionId"`
	RunID     string `json:"runId"`
	Prompt    string `json:"prompt"`
}

// AgentSessionOpenSubagentParams names a subagent of the parent SessionID by
// its child session.
type AgentSessionOpenSubagentParams struct {
	Protocol       int    `json:"protocol"`
	SessionID      string `json:"sessionId"`
	ChildSessionID string `json:"childSessionId"`
	TabID          string `json:"tabId,omitempty"`
}

type AgentSessionStopSubagentParams struct {
	RunID string `json:"runId"`
}

// AgentSessionStopSubagentResult is how the stopped run ended; Forced is set
// when its child ignored the stop and was dropped.
type AgentSessionStopSubagentResult struct {
	Status string `json:"status"`
	Cause  string `json:"cause,omitempty"`
	Forced bool   `json:"forced,omitempty"`
}

// AgentRoleInfo is a subagent role. Access is "read" or "write"; Source is
// "builtin" or "user". Tools is absent for a role that keeps its parent's
// tools; Model is "provider/id".
type AgentRoleInfo struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Access      string   `json:"access"`
	Source      string   `json:"source"`
	Tools       []string `json:"tools,omitempty"`
	Model       string   `json:"model,omitempty"`
	Thinking    string   `json:"thinking,omitempty"`
	Disabled    bool     `json:"disabled,omitempty"`
	Path        string   `json:"path,omitempty"`
	Overrides   bool     `json:"overrides,omitempty"`
	Warnings    []string `json:"warnings,omitempty"`
}

// AgentRoleProblem is a user role file that could not be loaded.
type AgentRoleProblem struct {
	Path   string `json:"path"`
	Field  string `json:"field,omitempty"`
	Reason string `json:"reason"`
}

type AgentSessionListRolesResult struct {
	Roles    []AgentRoleInfo    `json:"roles"`
	Problems []AgentRoleProblem `json:"problems"`
}

// AgentToolInfo is a tool a role may list.
type AgentToolInfo struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

type AgentSessionListToolsResult struct {
	Tools []AgentToolInfo `json:"tools"`
}

type AgentRoleNameParams struct {
	Name string `json:"name"`
}

// AgentRoleDefinition is a role's file as the user edits it: the user's
// file, else the built-in one. HasBuiltin is set when removing the user's
// file brings a built-in role back. The fields are the file's as written
// (Access as declared, Tools absent for the parent's tools); Problem says
// why a broken file does not load, and its fields are then empty.
type AgentRoleDefinition struct {
	Name        string   `json:"name"`
	Content     string   `json:"content"`
	Source      string   `json:"source"`
	Overrides   bool     `json:"overrides,omitempty"`
	HasBuiltin  bool     `json:"hasBuiltin,omitempty"`
	Description string   `json:"description"`
	Model       string   `json:"model"`
	Thinking    string   `json:"thinking"`
	Access      string   `json:"access"`
	Tools       []string `json:"tools,omitempty"`
	Disabled    bool     `json:"disabled,omitempty"`
	// MaxTurns and TimeoutSeconds are the role's limits; 0 is none.
	MaxTurns       int    `json:"maxTurns,omitempty"`
	TimeoutSeconds int    `json:"timeoutSeconds,omitempty"`
	Problem        string `json:"problem,omitempty"`
}

// AgentSessionSaveRoleParams writes the user's file of a role. Create asks
// for a new role; an edit with ExpectedOriginalContent fails when the role
// changed since it was read.
type AgentSessionSaveRoleParams struct {
	Name                    string  `json:"name"`
	Content                 string  `json:"content"`
	Create                  bool    `json:"create,omitempty"`
	ExpectedOriginalContent *string `json:"expectedOriginalContent,omitempty"`
}

type AgentSessionSaveRoleResult struct {
	Saved bool `json:"saved"`
}

type AgentSessionRemoveRoleResult struct {
	Removed bool `json:"removed"`
}
