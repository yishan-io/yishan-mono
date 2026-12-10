package taskclient

import (
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/rpc"
)

// Update changes the metadata of task update.ID.
func (c Client) Update(update localtask.UpdateParams) (localtask.Task, error) {
	return call[localtask.Task](c, rpc.MethodLocalTaskUpdate, update)
}

// LinkWorkspace links a task to a workspace.
func (c Client) LinkWorkspace(taskID, workspaceID string) (localtask.WorkspaceLink, error) {
	params := localtask.LinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID}
	return call[localtask.WorkspaceLink](c, rpc.MethodLocalTaskLinkWorkspace, params)
}

// ReadDocument reads one context document of a task.
func (c Client) ReadDocument(taskID, document string) (localtask.DocumentResult, error) {
	params := localtask.ReadDocumentParams{ID: taskID, Document: document}
	return call[localtask.DocumentResult](c, rpc.MethodLocalTaskReadDocument, params)
}

// WriteDocument replaces one context document of a task.
func (c Client) WriteDocument(taskID, document, content string) (localtask.DocumentWriteResult, error) {
	params := localtask.WriteDocumentParams{ID: taskID, Document: document, Content: content}
	return call[localtask.DocumentWriteResult](c, rpc.MethodLocalTaskWriteDocument, params)
}

// AppendNote appends content to the notes of a task.
func (c Client) AppendNote(taskID, content string) (localtask.DocumentWriteResult, error) {
	params := localtask.AppendNoteParams{ID: taskID, Content: content}
	return call[localtask.DocumentWriteResult](c, rpc.MethodLocalTaskAppendNote, params)
}

// Finish writes the outcome of a task, then marks it done.
func (c Client) Finish(taskID, outcome string) (localtask.FinishResult, error) {
	params := localtask.FinishParams{ID: taskID, Outcome: outcome}
	return call[localtask.FinishResult](c, rpc.MethodLocalTaskFinish, params)
}

// AgentTemplate returns the agent's default task template, or the first
// template when that one is missing. It reports false when there is none.
func (c Client) AgentTemplate() (localtask.TemplatesResult, localtask.Template, bool, error) {
	templates, err := call[localtask.TemplatesResult](c, rpc.MethodLocalTaskGetTemplates, map[string]any{})
	if err != nil {
		return templates, localtask.Template{}, false, err
	}
	template, ok := SelectAgentTemplate(templates)
	return templates, template, ok, nil
}

// SelectAgentTemplate picks the agent's default template, else the first.
func SelectAgentTemplate(templates localtask.TemplatesResult) (localtask.Template, bool) {
	for _, template := range templates.Templates {
		if template.ID == templates.AgentDefaultID {
			return template, true
		}
	}
	if len(templates.Templates) == 0 {
		return localtask.Template{}, false
	}
	return templates.Templates[0], true
}
