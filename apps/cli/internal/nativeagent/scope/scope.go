// Package scope names where a Yishan agent session works. Tools that act on
// the user's workspaces and tasks read it instead of environment variables.
package scope

// Scope is a session's workspace and the project it belongs to, and what
// kind of session it is. Any field may be empty: a session outside every
// workspace has no project.
type Scope struct {
	// CWD is the session's working directory.
	CWD string
	// SessionID is the session's id.
	SessionID   string
	WorkspaceID string
	ProjectID   string
	// WorkspacePath is the workspace's folder, which CWD is in. A subagent
	// has its parent's, wherever it works. Empty when there is none.
	WorkspacePath string
	// Automation names the automation that runs the session and its
	// subagents; empty for a user's chat.
	Automation string
	// RemoteHost marks a session a cloud agent runs for a task: it sees no
	// user-scope memory.
	RemoteHost bool
	// Scheduled marks a session that runs a scheduled job, and its
	// subagents: nobody is there, and they do not manage scheduled jobs.
	Scheduled bool
	// Subagent marks a session another session started for a role.
	Subagent bool
	// Tools is the session's tool allowlist; nil when it has every tool.
	Tools []string
}
