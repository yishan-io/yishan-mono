// Package task is the Local Task tools: the Yishan agent's, which call the
// daemon's Local Task service directly, and those of `yishan mcp`, which call
// it over RPC. Both are scoped to one project, and Guide says how to use them.
package task

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// Backend is the Local Task service the tools use; *localtask.Service is one.
type Backend interface {
	Create(ctx context.Context, req localtask.CreateParams) (localtask.Task, error)
	Get(ctx context.Context, req localtask.IDParams) (localtask.Task, error)
	List(ctx context.Context, req localtask.ListParams) ([]localtask.Task, error)
	Search(ctx context.Context, req localtask.SearchParams) ([]localtask.SearchResult, error)
	Update(ctx context.Context, req localtask.UpdateParams) (localtask.Task, error)
	LinkWorkspace(ctx context.Context, req localtask.LinkWorkspaceParams) (localtask.WorkspaceLink, error)
	ReadDocument(ctx context.Context, req localtask.ReadDocumentParams) (localtask.DocumentResult, error)
	WriteDocument(ctx context.Context, req localtask.WriteDocumentParams) (localtask.DocumentWriteResult, error)
	AppendNote(ctx context.Context, req localtask.AppendNoteParams) (localtask.DocumentWriteResult, error)
	Finish(ctx context.Context, req localtask.FinishParams) (localtask.FinishResult, error)
	GetTaskTemplates(ctx context.Context, req struct{}) (localtask.TemplatesResult, error)
}

// Extension registers the task tools for a session working in sc, and adds
// Guide to its prompt.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "task",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, tool := range Tools(backend, sc.ProjectID) {
				api.RegisterTool(tool)
			}
			api.OnBeforeAgentStart(addGuide)
			return nil
		},
	}
}

// Tools returns the task tools for the tasks of projectID, or the global tasks
// when it is empty.
func Tools(backend Backend, projectID string) []extension.ToolDefinition {
	return operations{backend: backend, projectID: projectID}.tools()
}
