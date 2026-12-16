---
title: Getting started
description: Install Yishan, connect a model, add a project and hand off your first piece of work.
order: 1
---

This page takes you from download to your first workspace in about five minutes. Shortcuts use **Cmd** on macOS and **Ctrl** on Linux.

## 1. Install

Download Yishan from [yishan.io](https://yishan.io) or the [releases page](https://github.com/yishan-io/yishan-mono/releases/latest).

| Platform | Download |
|---|---|
| macOS, Apple silicon | `.dmg` (arm64) |
| macOS, Intel | `.dmg` (x64) |
| Linux, x64 | `.AppImage`, `.deb` or `.rpm` |

There is no Windows build yet.

When you open the app, it starts the Yishan daemon in the background. The daemon is the local process that runs agents, terminals and workspaces. You don't need an account.

## 2. Connect a model

The Yishan agent uses a model provider that you choose. Add one before you start the agent:

1. Open **Settings → Agent → Model Providers**.
2. Choose a provider and add an API key, or sign in with a subscription where the provider supports it.
3. Pick a default model. You can also change the model later from the model picker in a chat.

Provider keys set as environment variables are picked up too. Your keys stay on your machine; see [Your data](/docs/your-data).

## 3. Add a project

On the first screen, choose **Create your first project**. You can:

- pick a **local folder**, or
- paste a **Git URL**, and Yishan clones it for you.

A project must be a Git repository to have workspaces. A folder that is not a Git repository opens as a plain folder, without workspaces. A repository with no remote works too; Yishan picks up the remote when you add one.

## 4. Open a workspace

Press **Cmd+N** to create a workspace. A workspace is a Git worktree: its own branch and its own copy of the files, next to your main checkout.

- **Source branch**: where the new branch starts. The default is `origin/main` (or `origin/master`).
- **Name**: Yishan turns it into the branch name. To add a prefix such as your Git user name, go to **Settings → Work → Workspace**.

Yishan creates the worktree, links the project's context folder into it, and runs the project's setup script if there is one. Nothing in your main checkout changes.

## 5. Hand off the work

In a new workspace, choose **Open agent chat** (**Cmd+Shift+A**) and describe what you want, the way you would brief a teammate.

The Yishan agent works under written rules: before it edits files, it states the goal, what "done" means and what is out of scope, and it asks before it goes outside that scope or does anything hard to undo. When it finishes, review the changes in the workspace and decide what to keep.

You can run several workspaces at once. Each one has its own branch, terminals and chat.

## Use Claude Code

Yishan also runs [Claude Code](https://docs.anthropic.com/en/docs/claude-code). Install Claude Code first, then:

- open a terminal in a workspace (**Cmd+T**) and run `claude`, or
- choose Claude Code as the agent when you create a workspace with a task prompt.

In a Yishan terminal, `claude` starts with your project memory, and memory is extracted from its sessions. See [Memory](/docs/memory).

## Put the CLI on your PATH

The `yishan` command line tool manages workspaces, tasks and memory. To install it, go to **Settings → System → Command Line Tools**. It links the CLI to `~/.local/bin/yishan`.

To give Claude Code the Yishan skills for memory and workspaces, run:

```sh
yishan setup skills
```

## When you quit

The daemon keeps running after you close the app, so scheduled jobs and running agents carry on. The quit dialog lets you stop it this time. To always stop it, turn on **Quit daemon before app exits** in **Settings → System → Daemon**.
