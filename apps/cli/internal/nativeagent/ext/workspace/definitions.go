package workspace

import (
	"context"
	"encoding/json"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// The tools' input schemas, pi-workspace's without targetNode: the daemon
// creates workspaces on this machine only.
const (
	projectIDProperty = `"projectId": {"type": "string", ` +
		`"description": "Project id. Defaults to the session's project when available."}`
	orgIDProperty = `"orgId": {"type": "string", ` +
		`"description": "Organization id. Defaults to the session's organization when available."}`
	workspaceIDProperty = `"workspaceId": {"type": "string", ` +
		`"description": "Workspace id. Defaults to the session's workspace when available."}`
	listSchema = `{"type": "object", "properties": {` + projectIDProperty + `, ` + orgIDProperty + `}}`
	refSchema  = `{"type": "object", "properties": {` + projectIDProperty + `, ` + workspaceIDProperty + `, ` +
		orgIDProperty + `}}`
	createSchema = `{"type": "object", "required": ["branch"], "properties": {` + projectIDProperty + `, ` +
		orgIDProperty + `, "branch": {"type": "string", "description": "New worktree branch name."}, ` +
		`"sourceBranch": {"type": "string", ` +
		`"description": "Source branch used to create the worktree. Defaults to main."}, ` +
		`"name": {"type": "string", "description": "Workspace name used for the local worktree path."}, ` +
		`"taskRunPrompt": {"type": "string", ` +
		`"description": "Optional Task ID reference for the launched agent chat."}, ` +
		`"taskRunModel": {"type": "string", "description": "Optional model override for the launched agent."}}}`
)

// createGuidelines are pi-workspace's, with the target agent named the agent.
var createGuidelines = []string{
	"Use workspace_create when the user wants a fresh worktree workspace for isolated feature work.",
	"After workspace_create, do not inspect or modify the new workspace from the current session unless the " +
		"user explicitly asks to move there.",
	"Only same-project Task delegation is supported. The target agent inherits the workspace project. Global " +
		"tasks remain usable and linkable in global scope; linking does not grant target read access.",
	"Persist complete requirements with task_start (or reuse the existing Task ID), then save notes and a " +
		"controller-frozen plan before workspace_create; afterwards use task_link_workspace with the original " +
		"Task ID and returned workspace ID.",
	"Use task_read with the original Task ID. Make sure its projectId is non-null and equals the target " +
		"project before workspace_create. Resolve the target from an explicit projectId override, otherwise " +
		"from the session's project. If either project is unknown, the task is global, the projects differ, or " +
		"the read fails, stop. Do not create a workspace or start a run. This is not a retryable association " +
		"failure. Do not recreate the Task or change scope to bypass the check.",
	"New-workspace runs use the Yishan agent through agent chat; do not pass an agent kind or a subagent " +
		"definition such as `builder`.",
	"Use workspace_create with a short intent-first taskRunPrompt, such as `Execute Task <Task ID>; first use " +
		"task_read to read its requirements and context.`, not the full requirements or context.",
	"The target agent must use task_read for that Task ID and existing notes/plan without waiting for " +
		"association. Do not create a replacement task.",
	"Only after the scope check passes and workspace creation succeeds, use association recovery. If " +
		"association fails, keep the original task/context and retry only task_link_workspace with the same " +
		"Task ID and known workspace ID. Do not recreate the workspace or launch another run.",
	"After a creation timeout or a run failure, inspect workspace and run state before any retry; do not retry " +
		"automatically or treat workspace creation as proof that chat started.",
}

type runner func(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error)

func (t tools) definitions() []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("workspace_list", "Workspace List", "List Yishan workspaces for a project.",
			"Use workspace_list to inspect existing workspaces before creating or closing one.",
			[]string{"Use workspace_list before closing or reusing a workspace when you need the current workspace " +
				"ids, branches, or local paths."}, listSchema, t.runList),
		define("workspace_find", "Workspace Find", "Find one Yishan workspace by id.",
			"Use workspace_find to inspect one known workspace id in detail.", nil, refSchema, t.runFind),
		define("workspace_create", "Workspace Create", "Create a new Yishan worktree workspace.",
			"Use workspace_create to create a new Yishan worktree workspace, optionally launching an agent task "+
				"run there.", createGuidelines, createSchema, t.runCreate),
		define("workspace_close", "Workspace Close", "Close a Yishan workspace.",
			"Use workspace_close when the user explicitly wants to close a workspace.",
			[]string{"Do not close a workspace automatically after task completion; only use workspace_close when " +
				"the user asks."}, refSchema, t.runClose),
	}
}

func define(
	name, label, description, snippet string, guidelines []string, schema string, run runner,
) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: name, Label: label, Description: description, PromptSnippet: snippet,
		PromptGuidelines: guidelines, Parameters: json.RawMessage(schema),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return run(ctx, raw)
		},
	}
}
