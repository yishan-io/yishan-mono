---
name: delegating-task
description: Use when a tracked Local Task should be carried out by an agent in a new workspace.
---

# Delegating a Task

A Local Task can be handed to an agent that runs in a new workspace of the same project. The task stays the source of the requirements and context: the target agent reads it, so the prompt that starts it stays short.

Only same-project delegation works. The target agent works in the workspace's project and cannot read a global task or a task of another project; linking a task to a workspace does not change that.

## Steps

1. Save the complete requirements and acceptance criteria with `task_start`, or reuse the existing task instead of creating a duplicate.
2. Save the relevant notes and the plan with `task_write` before the launch. Do not replace an existing plan that you do not own.
3. Read the task with `task_read`. Continue only when its `projectId` is set and equals the target project: an explicit project override, otherwise the session's project. If either project is unknown, the task is global, the projects differ, or the read fails, stop: create no workspace and start no run. Do not recreate the task or change its scope to get past this check.
4. Create the workspace with `workspace_create` and a short `taskRunPrompt`, such as `Execute Task <Task ID>; first use task_read to read its requirements and context.` Do not copy the requirements or the context into the prompt. The run uses the Yishan agent; pass `taskRunAgent: "claude"` only when the user asks for Claude Code.
5. Link the task to the new workspace with `task_link_workspace`.

The target agent reads the task by its id, then its notes and plan; it does not wait for the link, and its run may start before the link exists.

## Recovery

- If linking fails, keep the task, the workspace and the run. Retry only `task_link_workspace` with the same task id and workspace id.
- After a timeout or a failed run, look at the workspace and the run before you retry anything, and do not retry on your own. A successful `workspace_create` alone does not prove that the run started.
- Do not finish the task or close the workspace unless the user asks.
