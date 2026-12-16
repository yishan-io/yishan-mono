---
title: Tasks
description: Optional task records with a plan, notes and an outcome, which agents keep up to date as they work.
order: 6
---

Tasks are optional. Use them when a piece of work needs a record that outlives a chat: what the goal was, what was decided and what was delivered. Agents read and update tasks as they work, so you don't keep the record by hand.

## What a task holds

| Field | Values |
|---|---|
| Key | `<PREFIX>-<n>`, such as `WEB-12`. Set the prefix (3–5 letters) in the project's config |
| Title and description | The description often follows a template |
| Status | **New**, **Progressing**, **Done** or **Cancelled** |
| Priority | Low, medium or high |
| Tags | Your own labels. Manage them in **Settings → Work → Task Tags** |

Each task also has three Markdown documents:

| Document | Holds |
|---|---|
| `plan.md` | The current plan |
| `notes.md` | Research, decisions and evidence, dated |
| `outcome.md` | What was delivered, written when the task is finished |

They live in `~/.yishan/data/tasks/<month>/<task id>/`. In the app, open them from the task's **Files**.

A **global task** belongs to no project. Its key starts with `PERS-`.

## Find and create tasks

The **Tasks** button in the left sidebar opens the task hub. Search, and filter by project, status, priority and tags. **Create task** opens a new task.

In a workspace, the **Tasks** panel in the right sidebar shows the workspace's tasks. From its menu you can create a task or **Link task** to the workspace. A task and its workspace must be in the same project. Closing the workspace unlinks the task.

## Templates

A template fills in a new task's description. The built-in **Standard task** template has the sections Goal, Context, Acceptance Criteria and Notes.

In the create dialog you can save your own templates (up to 20) and choose one with **Set as agent default**: agents use that template when they create tasks.

## Start a task in a workspace

In the task hub, **Start** creates a workspace for a project task, links the task to it, and starts the Yishan agent with the task's title and description. The workspace is named after the task key and title, on a `task/...` branch.

To start a task with Claude Code instead, create a workspace with a task prompt and choose **Claude Code (terminal)**. See [Workspaces](/docs/workspaces#create-a-workspace).

## How agents use tasks

The **Yishan agent** has task tools: it can create, search, read and update tasks, write the plan and notes, and finish a task with an outcome. Agents can't mark a task Done without writing its outcome.

**Claude Code** gets the same tools from the Yishan MCP server. Run `yishan mcp config` and add the entry it prints to `~/.claude.json`.

From a terminal, use `yishan task`. See the [CLI reference](/docs/cli#tasks).
