---
title: Workspaces
description: One workspace per piece of work: its own branch, tabs, terminals, browser, changes and pull request.
order: 2
---

A workspace is where one piece of work happens. In a Git project, each workspace is a Git worktree: its own branch and its own copy of the files under `~/.yishan/worktrees/`. Your own checkout is the project's primary workspace, and it is never removed.

Shortcuts use **Cmd** on macOS and **Ctrl** on Linux.

## Create a workspace

Press **Cmd+N**. Choose the project, the source branch (by default `origin/main`) and a name; Yishan turns the name into the branch name. To prefix branch names, go to **Settings → Work → Workspace**.

Under **Task run (optional)** you can give a prompt and pick **Yishan agent (chat)** or **Claude Code (terminal)**, so an agent starts working as soon as the workspace is ready.

When a workspace is created, Yishan:

1. fetches and creates the worktree,
2. links the project's context folder as `.my-context`,
3. runs the project's setup script, if it has one.

## What a workspace holds

Each workspace has its own tabs. The **+** button opens a new one:

| Tab | Opens with |
|---|---|
| Agent chat | **Cmd+Shift+A** |
| Terminal | **Cmd+T** |
| Browser | **Cmd+Shift+B** |
| Whiteboard (an `.excalidraw` file in the workspace) | **Cmd+Shift+T** |
| Files | from the file tree, or **Cmd+P** to search |
| Diffs | **View all diffs** in the Changes panel |

**Split pane** splits the view right or down. **Cmd+1** to **Cmd+9** select a tab, **Cmd+W** closes one. Pin a tab to keep it.

The right sidebar has four panels: **Files** (**Cmd+Shift+F**), **Tasks**, **Changes** (**Cmd+Shift+G**) and **PR** (**Cmd+Shift+P**).

To change any shortcut, go to **Settings → General → Keyboard Shortcuts**.

## Switch between workspaces

Pick a workspace in the left sidebar, or press **Ctrl+Cmd+K** and **Ctrl+Cmd+J** (**Ctrl+Super** on Linux) for the previous and next one. The sidebar marks workspaces with something new for you.

## The browser tab

A browser tab is for the app you are building. **Open DevTools** inspects it, and **Select element on page** sends an element to the agent chat. The Yishan agent can read the same tab: console, network requests, a page snapshot and screenshots. It can click, type and run scripts only on local development pages such as `localhost`.

## Changes and pull requests

The **Changes** panel lists unstaged, staged and untracked files. From there you stage, discard, commit, amend and push, or publish the branch. It also compares the commits on your branch with the target branch.

The **PR** panel shows the branch's pull request: its review status, checks, deployments and history. You can merge it there, as a merge commit, a squash or a rebase.

Pull requests use the [GitHub CLI](https://cli.github.com). Install `gh` and sign in with `gh auth login`. **Settings → System → Command Line Tools** shows whether it is connected.

## Open in your editor

**Cmd+O** opens the workspace in the app you used last. The **Open Workspace in...** menu lists the editors Yishan found: VS Code, Cursor, Windsurf, Zed, Sublime Text, Xcode, Antigravity and the JetBrains IDEs.

## Project scripts and commands

Open a project's **Config** to set:

- **Setup script**: runs in a new workspace after it is created, for example to install dependencies.
- **Post script**: runs in a workspace before it is removed.
- **Project commands**: named commands you run from the title bar. Each one opens in a new terminal tab.

Scripts run in your login shell, in the workspace folder, with `YISHAN_WORKSPACE_ID` and `YISHAN_WORKSPACE_PATH` set. A script is stopped after 30 seconds. If the setup script fails, the workspace is still created and Yishan shows its output.

Terminals in a workspace have `YISHAN_WORKSPACE_ID` and `YISHAN_PROJECT_ID` set, which the `yishan` CLI uses.

## Close a workspace

Use **Close workspace** on the workspace in the sidebar. Yishan stops its terminals and agents, runs the post script, and removes the worktree.

- **Also remove workspace branch** is checked by default. Uncheck it to keep the branch.
- **Closing removes the worktree folder even if it has uncommitted changes.** Commit or push what you want to keep first.

**Cmd+Shift+W** closes the selected workspace without the dialog and keeps its branch.

If the files can't be removed, Yishan tells you and tries again at the next daemon start and every 15 minutes.

## Notifications

Yishan notifies you when an agent run finishes, when it fails, and when an agent asks a question. You get no notification for the chat or terminal you are looking at. Set them up in **Settings → General → Notifications**: system notifications, sounds and volume, and which events notify you.
