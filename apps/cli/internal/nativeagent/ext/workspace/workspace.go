// Package workspace is the Yishan agent's native workspace tools. Their names,
// inputs, descriptions and guidelines match pi-workspace, so prompts and the
// desktop's workspace cards work for both agents. The project and workspace
// ids default to the session's own.
package workspace

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/workspace"
)

// CreateRequest creates a worktree workspace, optionally with a task run.
type CreateRequest struct {
	ProjectID     string
	Branch        string
	SourceBranch  string
	Name          string
	TaskRunPrompt string
	TaskRunModel  string
	// TaskRunAgent is the agent kind of the task run; empty is the Yishan agent.
	TaskRunAgent string
}

// Created is a workspace whose creation completed, and its task run if any.
type Created struct {
	WorkspaceID      string
	LocalPath        string
	TaskRunStatus    string
	TaskRunSessionID string
	TaskRunTitle     string
}

// Closed is a workspace whose close was accepted.
type Closed struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

// Backend is what the tools do to workspaces.
type Backend interface {
	// List returns the workspaces on this machine.
	List(ctx context.Context) ([]workspace.Record, error)
	// Create creates a workspace and waits until its creation completed.
	Create(ctx context.Context, req CreateRequest) (Created, error)
	// Close closes a workspace; its cleanup continues in the background.
	Close(ctx context.Context, workspaceID string) (Closed, error)
}

// Extension registers the workspace tools for a session working in sc.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	tools := tools{backend: backend, scope: sc}
	return extension.NamedInlineExtension{
		Name:   "workspace",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, definition := range tools.definitions() {
				api.RegisterTool(definition)
			}
			return nil
		},
	}
}
