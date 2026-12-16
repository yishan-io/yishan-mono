---
title: Claude Code
description: Run Claude Code in Yishan workspaces, with your project memory, status in the app, task runs and scheduled jobs.
order: 4
---

Yishan runs [Claude Code](https://docs.anthropic.com/en/docs/claude-code) next to the Yishan agent. Install Claude Code yourself; Yishan finds `claude` on your `PATH`. **Settings → Agent → Agent CLIs** shows whether it was detected and which version.

## In a Yishan terminal

Open a terminal in a workspace (**Cmd+T**) and run `claude`. In a Yishan terminal, `claude` goes through a small wrapper in `~/.yishan/bin/`. The wrapper:

- starts the real `claude` with `--add-dir` set to your context folders, so Claude Code can read your plans, notes and memory,
- tells the app when Claude Code starts, waits for your input, finishes or fails, so the workspace shows **Task running**, **Waiting for your input**, **Task completed** or **Task failed**.

## Memory

Claude Code shares your [memory](/docs/memory) with the Yishan agent:

- when a session starts, it gets your memory block,
- when a session stops, Yishan extracts what is worth keeping.

This works only in a Yishan terminal.

## Hooks Yishan adds

To do this, Yishan adds hooks to `~/.claude/settings.json`. Each one is marked `YISHAN_MANAGED_HOOK=claude`:

| Hook | Used for |
|---|---|
| `SessionStart` | Gives the session your memory block |
| `UserPromptSubmit`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure` | Show Claude Code's status in the app |
| `Stop` | Shows that the session finished, and extracts memory from it |

The daemon writes these hooks each time it starts. `yishan setup hook --remove` removes them, but they come back at the next daemon start.

## Task runs

When you create a workspace with a task prompt, you can choose **Claude Code (terminal)** as the agent. Yishan opens a terminal in the new workspace and runs `claude` with your prompt there, so you can follow and answer it. From the CLI:

```sh
yishan workspace create --project-id <id> --branch my-change --task-run-agent claude --task-run-prompt "..."
```

## Scheduled jobs

A [scheduled job](/docs/scheduled-jobs) can use Claude Code. It runs without a terminal:

```sh
claude -p "<prompt>" --permission-mode bypassPermissions --session-id <id>
```

Because nobody is there to answer, the job runs with **all permission prompts skipped**. Use it only for prompts you trust. In the run history, **Continue in terminal** reopens the session with `claude --resume`.

## Skills and the Yishan MCP server

To give Claude Code the Yishan skills for memory and workspaces, run:

```sh
yishan setup skills
```

It installs `yishan-memory` and `yishan-workspace` into `~/.claude/skills/`.

To give Claude Code Yishan's task, workspace and browser tools, add the Yishan MCP server. `yishan mcp config` prints the entry to add to `~/.claude.json`.

## What Claude Code doesn't get

The Yishan agent's [computer use](/docs/mcp-and-computer-use#computer-use) and its [MCP servers](/docs/mcp-and-computer-use) are not shared with Claude Code. Claude Code keeps its own MCP setup.
