import { getString } from "./toolCall";

/**
 * The action each tool takes, as a key of agentChat.toolCard.actions. A card
 * shows it before what the call acted on, so that two calls on the same task
 * or path still say which tool ran.
 */
const TOOL_ACTIONS: Readonly<Record<string, string>> = {
  read: "read",
  edit: "edit",
  write: "write",
  bash: "run",
  grep: "search",
  find: "findFiles",
  ls: "listDirectory",
  web_fetch: "fetch",
  memory_read: "readMemory",
  memory_search: "searchMemory",
  memory_save: "saveMemory",
  lsp_diagnostics: "diagnostics",
  lsp_fix: "fix",
  workspace_list: "listWorkspaces",
  workspace_find: "findWorkspace",
  workspace_create: "createWorkspace",
  workspace_close: "closeWorkspace",
  task_start: "startTask",
  task_list: "listTasks",
  task_search: "searchTasks",
  task_update: "updateTask",
  task_append_note: "appendNote",
  task_finish: "finishTask",
  task_link_workspace: "linkWorkspace",
  task_template_read: "readTemplate",
  scheduled_job_list: "listJobs",
  scheduled_job_create: "createJob",
  scheduled_job_update: "updateJob",
  scheduled_job_delete: "deleteJob",
  scheduled_job_run: "runJob",
  scheduled_job_runs: "jobRuns",
  codegraph_search: "searchCode",
  codegraph_callers: "callers",
  codegraph_callees: "callees",
  codegraph_impact: "impact",
  codegraph_explore: "exploreCode",
  codegraph_node: "symbol",
  codegraph_status: "indexStatus",
  codegraph_files: "indexedFiles",
};

/** The documents task_read and task_write name; task_read without one reads the brief. */
const TASK_DOCUMENTS = new Set(["plan", "notes", "outcome"]);

/** The action key of a call, or null for a tool without one. */
export function getToolActionKey(toolName: string, args: Readonly<Record<string, unknown>>): string | null {
  if (toolName === "task_read" || toolName === "task_write") {
    const document = getString(args, "document");
    const verb = toolName === "task_read" ? "read" : "write";
    if (document && TASK_DOCUMENTS.has(document)) return `${verb}Task${document[0]?.toUpperCase()}${document.slice(1)}`;
    return toolName === "task_read" ? "readTaskBrief" : "writeTask";
  }
  return Object.hasOwn(TOOL_ACTIONS, toolName) ? (TOOL_ACTIONS[toolName] ?? null) : null;
}
