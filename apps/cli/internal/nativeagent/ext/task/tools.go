package task

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

const startDescription = "Create a Local Task in the current project (a global one without a " +
	"project). The daemon assigns its id. Describe the task in one of two ways, never both: goal, context " +
	"and acceptanceCriteria, which become the description's sections, or a single description. A call " +
	"that has description and any of the other three is refused. Pass workspaceId only for a " +
	"non-primary workspace."

// tool is one task tool: its definition and what it does.
type tool struct {
	name, label, description string
	run                      func(ctx context.Context, raw json.RawMessage) (string, any, error)
}

func (o operations) tools() []extension.ToolDefinition {
	tools := []tool{
		{"task_start", "Start Task", startDescription, o.runStart},
		{"task_link_workspace", "Link Task Workspace", "Link an existing Local Task to a workspace. It only " +
			"records the link: it starts no run and changes nothing else. Linking the same pair again returns the " +
			"existing link; a task may be linked to several workspaces.", o.runLink},
		{"task_list", "List Tasks", "List the Local Tasks of the current project (the global tasks without " +
			"one), filtered by status, priority, workspace or tags.", o.runList},
		{"task_search", "Search Tasks", "Search the Local Tasks of the current project by text, with the " +
			"same filters as task_list. Use it to find a related task before starting a new one.", o.runSearch},
		{"task_read", "Read Task", "Read a Local Task. Without document, or with document task, it returns " +
			"the read-only brief: title, status, priority, tags, project, external link and description. " +
			"With plan, notes or outcome it returns that document.", o.runRead},
		{"task_update", "Update Task", "Change a Local Task's title, description, priority, external link or " +
			"tags, or set its status to new, progressing or cancelled. It cannot set done: use task_finish.",
			o.runUpdate},
		{"task_write", "Write Task Document", "Replace a Local Task's plan, notes or outcome document with " +
			"the given Markdown. Use it to revise the plan, or to reorganize notes when the user asks.", o.runWrite},
		{
			"task_append_note",
			"Append Task Note",
			"Append a dated, factual entry to a Local Task's notes, with evidence a reader can check " +
				"(file paths, commands, error text).",
			o.runAppend,
		},
		{"task_finish", "Finish Task", "Write a Local Task's outcome, then mark it done. Only when the user " +
			"explicitly asks to complete the task.", o.runFinish},
		{
			"task_template_read",
			"Read Task Template",
			"Read the template a task description follows: its headings, in order.",
			o.runTemplate,
		},
	}
	definitions := make([]extension.ToolDefinition, 0, len(tools))
	for _, t := range tools {
		definitions = append(definitions, t.definition())
	}
	return definitions
}

func (t tool) definition() extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: t.name, Label: t.label, Description: t.description, Parameters: toolschema.Load(schemas, t.name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			text, details, err := t.run(ctx, raw)
			if err != nil {
				return extension.AgentToolResult{}, fmt.Errorf("%s: %w", t.name, err)
			}
			return result(text, details), nil
		},
	}
}

// maxResultBytes bounds a result's text, as pi's truncateHead does by default.
const maxResultBytes = 50 * 1024

func result(text string, details any) extension.AgentToolResult {
	truncated := len(text) > maxResultBytes
	if truncated {
		text = truncateUTF8(text, maxResultBytes)
	}
	merged := map[string]any{}
	if raw, err := json.Marshal(details); err == nil {
		_ = json.Unmarshal(raw, &merged)
	}
	merged["truncated"] = truncated
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: merged,
	}
}

func truncateUTF8(text string, limit int) string {
	for limit > 0 && limit < len(text) && text[limit]&0xC0 == 0x80 {
		limit--
	}
	return text[:limit]
}

func (o operations) runStart(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[startInput](raw)
	if err != nil {
		return "", nil, err
	}
	created, err := o.start(ctx, in)
	return "Started task " + created.ID + ".", created, err
}

func (o operations) runLink(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[linkInput](raw)
	if err != nil {
		return "", nil, err
	}
	found, err := o.get(ctx, in.ID)
	if err != nil {
		return "", nil, err
	}
	link, err := o.backend.LinkWorkspace(
		ctx,
		localtask.LinkWorkspaceParams{TaskID: found.ID, WorkspaceID: in.WorkspaceID},
	)
	text := fmt.Sprintf("Linked task %s to workspace %s.", link.LocalTaskID, link.WorkspaceID)
	return text, map[string]any{"id": link.LocalTaskID, "workspaceId": link.WorkspaceID, "link": link}, err
}

func (o operations) runList(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[listInput](raw)
	if err != nil {
		return "", nil, err
	}
	tasks, err := o.list(ctx, in)
	return taskLines(tasks), map[string]any{"tasks": tasks}, err
}

func (o operations) runSearch(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[searchInput](raw)
	if err != nil {
		return "", nil, err
	}
	tasks, err := o.search(ctx, in)
	return taskLines(tasks), map[string]any{"tasks": tasks}, err
}

func (o operations) runUpdate(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[updateInput](raw)
	if err != nil {
		return "", nil, err
	}
	updated, err := o.update(ctx, in)
	return "Updated task " + updated.ID + ".", updated, err
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition { return operations{}.tools() }
