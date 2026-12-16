---
title: Your data
description: Where Yishan keeps everything on your machine, and exactly what leaves it.
order: 9
---

Yishan keeps your work on your machine, in one folder you can look inside. This page lists what is in it and every request that leaves your machine.

## The Yishan home

Everything lives in the **Yishan home**, `~/.yishan` by default, on macOS and Linux.

To use another folder, set `YISHAN_HOME` to an absolute path. On macOS, an app opened from Finder or the Dock doesn't see your shell's environment variables, so `YISHAN_HOME` applies only when you start the app with it set.

## What is inside

| Path | Holds |
|---|---|
| `data/yishan.db` | Projects, workspaces, tasks, settings, token usage and model provider credentials (encrypted) |
| `data/memory/` | Personal memory files, and `memory.db`: the memory search index and change history |
| `data/tasks/` | Task documents: `plan.md`, `notes.md` and `outcome.md` for each task |
| `contexts/<project>/` | Each project's context folder, including its memory files |
| `worktrees/<repo>/<workspace>/` | The Git worktree of each workspace |
| `repos/` | Clones of projects you added by URL |
| `agent/sessions/` | Transcripts of Yishan agent sessions |
| `agent/mcp.json` | Your MCP servers, and `mcp-approvals.json`: which project servers you approved |
| `agent/skills/` | Your Yishan agent skills |
| `logs/daemon.log` | The daemon log |
| `backups/` | Backups taken before an upgrade |
| `tools/` | Tools downloaded on demand, such as open-computer-use |
| `bin/`, `shell/` | Terminal wrappers, such as the one for `claude`, and shell integration |
| `cloud/credential.yaml` | Your account sign-in, only if you signed in. Delete it to sign out |

## Workspaces and `.my-context`

Each workspace is a Git worktree under `~/.yishan/worktrees/`. Your main checkout stays as it is.

Each worktree gets a `.my-context` link to the project's context folder in `~/.yishan/contexts/`, so plans, notes and memory sit next to the code. The link is added to `.git/info/exclude`, so it is never committed. To turn the link off for a project, switch off **Context** in the project's settings.

## Model provider credentials

API keys and subscription sign-ins are stored encrypted in `data/yishan.db`:

- On **macOS**, the encryption key is in the system keychain, under "Yishan Agent".
- On **Linux**, the key is the file `agent/credentials.key`, readable only by you.

## What leaves your machine

| Request | When | Goes to |
|---|---|---|
| Your prompts and the code the agent reads | When an agent runs | The model provider you chose, with your own credentials |
| Git fetch, pull and push | When you or the agent run them | Your own Git remotes |
| Update check | When the app starts, then every 15 minutes | GitHub releases |
| Model price list, to estimate token costs | Once a day | GitHub |
| Mermaid library | When a Markdown preview has a Mermaid diagram | jsDelivr CDN |
| open-computer-use download | When you turn on computer use | GitHub |
| Web pages | When you open them in the built-in browser | Those sites |
| Account and voice input | Only if you sign in | api.yishan.io |

Yishan sends no usage data or telemetry to us. See the [privacy page](/privacy) for details.

## Backups and upgrades

Before an upgrade changes your home, Yishan backs up what it will change to `backups/<version>-<time>/`. To put a backup back:

```sh
yishan upgrade restore <backup>
```

To back up Yishan yourself, copy `data/` and `contexts/`. Worktrees are Git branches, so push the ones you want to keep.
