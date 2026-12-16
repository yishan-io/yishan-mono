---
title: Yishan agent
description: The built-in coding agent: chat, the rules it works by, its tools, subagents, skills and project instructions.
order: 3
---

The Yishan agent is the coding agent built into Yishan. It runs on your machine, in a workspace, with the model provider you choose. To set up a provider, see [Getting started](/docs/getting-started#2-connect-a-model).

## The chat

Open a chat in a workspace with **Cmd+Shift+A**.

- **Model and thinking**: pick the model with **Select model**, and the thinking level from Off to Max.
- **Attachments**: paste images, drag files from the file tree, or type `@` to mention a file. Long pasted text becomes an attachment. From a browser tab you can send a page element to the chat.
- **While it works**: a message you send during a run steers the current run. Press **Stop** to end the turn; the session stays open.
- **Context**: the **CTX** chip shows how much of the model's context is used, token counts and cost. Yishan compacts the context automatically near the limit, or when you press **Compact context**.
- **History**: the **Session history** button in the tab bar reopens a past chat.

## The rules it works by

The agent follows a written working agreement. You can read it in full in [instructions.md](https://github.com/yishan-io/yishan-mono/blob/main/apps/cli/internal/nativeagent/prompt/instructions.md).

1. **Align before editing.** Before it changes files, it writes the goal, what "done" means and what is out of scope. If a request can be read two ways, it asks.
2. **Heartbeat.** It posts a short update every 10 tool calls.
3. **Scope gate.** Before it edits a file the goal doesn't need, or adds a dependency or a new file, it stops and asks.
4. **Stop rule.** After 3 failures, or 20 calls without a new finding, it stops and reports.
5. **Closing diff check.** At the end it runs `git status` and `git diff --stat`, lists every changed file and flags changes outside the scope.
6. **Closing report.** It ends with what changed, what was verified, what was not, and the risks.
7. **Corrections.** When you correct it, it shows what was wrong and which earlier changes are affected.

These rules are part of the agent's instructions. They are not yet enforced by Yishan itself.

## Tools

Besides reading, editing, writing and running shell commands, the agent has these tools:

| Tool | What it does |
|---|---|
| Ask user | Asks you a question, with options to choose from |
| Browser | Opens, reads and inspects the workspace's browser tabs: console, network, page snapshot, screenshots. Clicking, typing and running scripts work only on local development pages |
| Web fetch | Reads public web pages as Markdown |
| LSP | Reports lint and type errors and applies fixes such as organizing imports |
| Code graph | Finds callers, callees and impact, when the `codegraph` CLI is installed |
| Memory | Searches, reads and saves [memory](/docs/memory) |
| Tasks | Starts, reads and updates [tasks](/docs/tasks) |
| Workspaces | Lists, creates and closes [workspaces](/docs/workspaces) |
| Scheduled jobs | Creates and manages [scheduled jobs](/docs/scheduled-jobs) |
| MCP | Tools from your [MCP servers](/docs/mcp-and-computer-use) |
| Agent | Hands a piece of work to a subagent |

## Subagents

The agent can hand work to a subagent: a separate session with its own role. Subagents can't start subagents of their own.

| Role | Use |
|---|---|
| `builder` | Implement and verify one scoped change |
| `explore` | Read-only research |
| `code-reviewer` | Review changes for bugs, regressions and missing tests |
| `plan-reviewer` | Review a plan for coverage, sizing and verification |
| `general` | A short task that fits no other role |

Read-only subagents can run side by side, up to 4 at a time. Subagents that change files take turns.

To start one yourself, type `/agent <role> <task>` in the chat; it runs in the background. `/agents` lists the roles.

### Your own roles

Manage roles in **Settings → Agent → Subagents**, or add a Markdown file to `~/.yishan/agent/agents/`. A role with the same name as a built-in one replaces it.

```markdown
---
name: docs-writer
description: Write and update user docs in plain English.
tools: read, edit, write, grep, find
thinking: medium
---
You write user documentation. Keep sentences short...
```

Other fields: `model` (`provider/id`), `access` (`read` or `write`), `max_turns`, `timeout_seconds` and `disabled`. A role that lists `edit`, `write` or `bash`, or lists no tools, counts as a write role.

## Skills

A skill is a `SKILL.md` file with a `name` and `description`, holding instructions the agent loads when they fit the work. Type `/` in the chat to run one directly.

Yishan looks for skills in this order; the first skill with a given name wins:

1. `.agents/skills/` in the project, from the current folder up to the repository root
2. `~/.yishan/agent/skills/`
3. `~/.agents/skills/`
4. Built-in skills: `delegating-task`, `executing-plans`, `editing-whiteboards`

Manage skills in **Settings → Agent → Skills**. **Add skill** installs a skill from a GitHub repository or URL into `~/.agents/skills/`. Subagents don't load skills.

## Project instructions

The agent reads instruction files from your home folder and from every folder between the filesystem root and the workspace. In each folder it uses the first of `AGENTS.override.md`, `AGENTS.md` or `CLAUDE.md`. So an existing `AGENTS.md` or `CLAUDE.md` works as it is.

## Language servers

The LSP tools use language servers already on your `PATH`, such as `gopls`, `rust-analyzer`, `ruff`, `clangd` or `biome`. Yishan doesn't download them. To add or change a server, edit `~/.yishan/agent/lsp.json`:

```json
{
  "servers": {
    "gopls": { "command": ["gopls"], "extensions": [".go"] }
  }
}
```
