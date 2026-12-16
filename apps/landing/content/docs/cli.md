---
title: CLI reference
description: Every yishan command: workspaces, tasks, memory, the daemon, setup and upgrades.
order: 10
---

The `yishan` command line tool talks to the same local daemon as the app. Use it from any terminal, script or SSH session.

## Install

- **From the app**: **Settings → System → Command Line Tools**. It links the CLI to `~/.local/bin/yishan`.
- **Standalone**, on macOS or Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh
```

The script takes `--version`, `--bin-dir` (default `/usr/local/bin`), `--daemon` to run the daemon as a launchd or systemd service, and `--force`.

To update a standalone install, run `yishan self-update`.

## Global flags

| Flag | Does |
|---|---|
| `-o, --output json` | Prints JSON, for scripts |
| `--log-level` | Sets the log level |

The Yishan home is `~/.yishan`, or `YISHAN_HOME` when set to an absolute path. In a Yishan terminal, `YISHAN_PROJECT_ID` and `YISHAN_WORKSPACE_ID` are set for you.

## Workspaces

| Command | Does |
|---|---|
| `yishan workspace list` | Lists workspaces. `--project-id` for one project |
| `yishan workspace find --project-id <id> --workspace-id <id>` | Shows one workspace and its path |
| `yishan workspace create --project-id <id>` | Creates a workspace: `--branch`, `--source-branch`, `--name` |
| `yishan workspace close --project-id <id> --workspace-id <id>` | Closes a workspace |
| `yishan project list` | Lists projects |

To start an agent in the new workspace, add `--task-run-prompt "<prompt>"`, with `--task-run-agent yishan` or `claude` and an optional `--task-run-model`.

## Tasks

| Command | Does |
|---|---|
| `yishan task start` | Creates a task: `--title`, `--description` or `--goal`, `--context`, `--acceptance-criterion`, `--priority`, `--tag`, `--workspace-id` |
| `yishan task list` | Lists tasks: `--status`, `--priority`, `--tag`, `--workspace-id` |
| `yishan task search <query>` | Searches tasks |
| `yishan task read <id>` | Shows a task. `--document notes`, `plan` or `outcome` for its documents |
| `yishan task update <id>` | Changes a task's fields or status |
| `yishan task write <id>` | Replaces a document: `--document`, `--content` or `--file` |
| `yishan task append-note <id>` | Adds to the task's notes |
| `yishan task link-workspace <id>` | Links a task to a workspace |
| `yishan task template-read` | Shows the task description template |
| `yishan task finish <id>` | Completes a task: `--outcome` or `--file` |

Every task command needs a scope: `--project-id`, the `YISHAN_PROJECT_ID` of a Yishan terminal, or `--global` for global tasks. `update` can't set a task to done; use `finish`.

## Memory

| Command | Does |
|---|---|
| `yishan memory list` | Lists entries. `--scope user` for personal, `--include-superseded` for all |
| `yishan memory get <slug>` | Shows one entry |
| `yishan memory save` | Saves an entry: `--type`, `--title`, `--body` or `--file`, `--pinned` |
| `yishan memory search <query>` | Searches entries |
| `yishan memory supersede <slug> --by <slug>` | Marks an entry as replaced |
| `yishan memory delete <slug>` | Deletes an entry |
| `yishan memory render` | Prints the block a new session would see |
| `yishan memory history` | Lists recorded changes |
| `yishan memory undo <batch-id>` | Undoes one batch of changes |
| `yishan memory reconcile` | Rebuilds the memory index from the files on disk |

See [Memory](/docs/memory) for how memory works.

## Terminals

| Command | Does |
|---|---|
| `yishan terminal list` | Lists terminal sessions. `--include-exited` for ended ones |
| `yishan terminal start --workspace-id <id>` | Starts a terminal session, with an optional `--command` |
| `yishan terminal stop --session-id <id>` | Stops a terminal session |
| `yishan terminal ports` | Lists ports detected in terminal sessions |

## The daemon

| Command | Does |
|---|---|
| `yishan daemon start` | Starts the daemon in the background |
| `yishan daemon stop` | Stops it |
| `yishan daemon restart` | Restarts it |
| `yishan daemon status` | Shows whether it runs |

## Setup and agents

| Command | Does |
|---|---|
| `yishan setup` | Installs the agent hooks and the Claude Code skills |
| `yishan setup hook` | Installs the hooks only. `--remove` removes them |
| `yishan setup skills` | Installs the Claude Code skills only. `--remove` removes them |
| `yishan setup state` | Shows what is installed |
| `yishan mcp` | Runs Yishan as an MCP server, with its workspace, task and browser tools |
| `yishan mcp config` | Prints the entry to add the Yishan MCP server to an agent's config |

## Upgrades

| Command | Does |
|---|---|
| `yishan upgrade` | Moves the Yishan home to this version's layout, after a backup. `--dry-run` shows what would change |
| `yishan upgrade restore <backup>` | Puts the home back as it was before an upgrade |
| `yishan self-update [version]` | Updates a standalone CLI install |
| `yishan version` | Prints the CLI version |

## Account

Signing in is optional; everything else works without an account.

| Command | Does |
|---|---|
| `yishan login` | Signs in through your browser |
| `yishan logout` | Signs out and removes the local credentials |
| `yishan whoami` | Shows the signed-in user |
