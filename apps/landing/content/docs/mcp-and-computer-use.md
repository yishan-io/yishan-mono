---
title: MCP and computer use
description: Give the Yishan agent more tools with MCP servers, approve project servers, and turn on computer use.
order: 8
---

MCP servers give the Yishan agent more tools, such as access to your issue tracker or docs. Computer use lets it operate desktop apps. Both are off until you set them up.

## Where servers come from

| Source | File | Needs approval |
|---|---|---|
| **Your servers** | `~/.yishan/agent/mcp.json` | No |
| **Project servers** | `.mcp.json` in the project, the same file Claude Code reads | Yes |
| **Built-in** | Computer use, when you turn it on | No |

For project servers, Yishan uses the nearest `.mcp.json` from the workspace folder up to the repository root. A project server with the same name as one of yours replaces it.

## The file format

```json
{
  "mcpServers": {
    "docs": {
      "command": "npx",
      "args": ["-y", "@example/docs-mcp"],
      "env": { "DOCS_TOKEN": "${DOCS_TOKEN}" }
    },
    "tracker": {
      "type": "http",
      "url": "https://mcp.example.com/mcp"
    }
  }
}
```

- **Local servers** run a `command` with `args`, `env` and `cwd`. `${VAR}` in `env` reads an environment variable.
- **Remote servers** use `"type": "http"` and a `url`, with optional `headers`.
- Every server can set `enabled` and `timeout` (60 seconds by default).

Server names may use letters, digits, `-` and `_`.

## Manage servers

Open **Settings → Agent → MCP Servers**.

- **Add server** takes a name and the server's JSON entry. Your own servers can be edited, turned on or off, and removed.
- **Tools** connects to a server and lists its tools.
- Project servers are listed for the workspace you have open.

Changes apply to agent sessions opened after them.

## Approving project servers

A project's `.mcp.json` comes with the code, so Yishan doesn't run its servers until you approve them. Until then they show **Needs approval**, and their tools fail with a note to approve them in settings.

To approve, press **Approve** on the server in **Settings → Agent → MCP Servers**. The approval covers that exact command and settings: if the command, arguments, environment or URL change, Yishan asks again. **Revoke** takes an approval back. Approvals are kept in `~/.yishan/agent/mcp-approvals.json`.

## Signing in to remote servers

For a remote server that uses OAuth, press **Sign in**. Yishan opens your browser and keeps the tokens encrypted in `~/.yishan/agent/mcp-auth.sealed`. A project server must be approved before you can sign in to it.

## MCP in subagents

The main agent connects all servers. A [subagent](/docs/yishan-agent#subagents) connects only the servers its role's `tools` list names, by tool or pattern: `mcp__docs__search`, `mcp__docs__*` or `mcp__*`.

## Computer use

Computer use lets the Yishan agent see the screen and operate desktop apps, through [open-computer-use](https://github.com/iFurySt/open-computer-use).

To turn it on, open **Settings → Agent → Computer Use** and switch on **Computer use**. Yishan downloads open-computer-use 1.1.6 from GitHub, checks it, and keeps it in `~/.yishan/tools/open-computer-use/`.

- **macOS**: the app needs **Accessibility** and **Screen Recording** permission. The page shows whether each is granted; **Open permission setup** walks you through it.
- **Linux**: no permission step.

**Uninstall** turns computer use off and deletes the download. On macOS the permissions you granted stay until you remove them in System Settings.

Computer use is for the Yishan agent only; Claude Code doesn't get these tools.
