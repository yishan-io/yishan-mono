// Package task is the Yishan agent's native Local Task tools. Their names,
// inputs, descriptions and result details match pi-task, so prompts and the
// desktop's task cards work for both agents. They call the daemon's Local Task
// service directly and are scoped to the session's project.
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

// Extension registers the task tools for a session working in sc.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	ops := operations{backend: backend, projectID: sc.ProjectID, organizationID: sc.OrganizationID}
	return extension.NamedInlineExtension{
		Name:   "ys-task",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, tool := range ops.tools() {
				api.RegisterTool(tool)
			}
			return nil
		},
	}
}
