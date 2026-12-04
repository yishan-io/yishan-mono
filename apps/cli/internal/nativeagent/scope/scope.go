// Package scope names where a Yishan agent session works. Tools that act on
// the user's workspaces and tasks read it instead of environment variables.
package scope

// Scope is a session's workspace and the project and organization it belongs
// to. Any field may be empty: a folder workspace has no project.
type Scope struct {
	// CWD is the session's working directory.
	CWD            string
	WorkspaceID    string
	ProjectID      string
	OrganizationID string
	// RemoteHost marks a session a cloud agent runs for a task: it sees no
	// user-scope memory.
	RemoteHost bool
}
