---
title: Memory
description: What Yishan remembers, where the files live, and how to read, change or undo them.
order: 5
---

Yishan keeps your decisions, conventions, preferences and discoveries as memory, so you don't explain the same thing twice. Every memory is a plain Markdown file on your disk, and every change to it is recorded.

## Two scopes

| Scope | Holds | Files |
|---|---|---|
| **Personal** | Things that apply to all your work, such as how you like code reviewed | `~/.yishan/data/memory/user/` |
| **Project** | Things about one project, such as its conventions and past decisions | `~/.yishan/contexts/<project>/memory/` |

Inside a workspace, the project folder also shows up as `.my-context/memory/`. Each folder has a generated `INDEX.md` that lists its entries.

## The file format

One memory is one file, named after its title:

```markdown
---
type: decision
title: Services throw typed AppError subclasses
created: 2026-11-28
updated: 2026-12-02
source: session
status: active
---
Service code never throws a raw Error. Handlers map each
AppError subclass to an HTTP status.
```

| Field | Values |
|---|---|
| `type` | `decision`, `convention`, `preference` or `discovery` |
| `title` | One line, up to 200 characters |
| `created`, `updated` | Dates as `YYYY-MM-DD` |
| `source` | Where the memory came from |
| `status` | `active`, or `superseded` when a newer entry replaces it |
| `supersededBy` | The newer entry, when `status` is `superseded` |
| `pinned` | `true` to always give the agent this entry in full |

## How memory gets written

- **You** add or edit entries in **Settings → Agent → Memory**, or with `yishan memory save`.
- **The agent** saves an entry when you tell it something worth keeping.
- **Extraction** reads finished work and writes what is worth keeping:
  - a Yishan agent session, once it has been quiet for 3 minutes,
  - a finished task's outcome,
  - a Claude Code session run in a Yishan terminal.

  Subagent runs and scheduled jobs are skipped. Extraction is always on. It uses your agent's default model; to pick another one, go to **Settings → Agent → Memory → Automatic Extraction**.

## Daily tidy-up

Ten minutes after the daemon starts, and then every 24 hours, Yishan tidies up each scope that changed:

- marks outdated entries as superseded,
- merges duplicates into one entry,
- shortens long titles.

It makes at most 10 changes per run and never touches pinned entries.

## What a new session sees

Each new session starts with a memory block of up to 8,000 characters:

1. pinned entries and personal entries, in full,
2. one line per other project entry (its title and a short summary), so the agent knows what to look up,
3. a count of entries that didn't fit.

Superseded entries are left out. The Yishan agent gets the block in its prompt. Claude Code gets it when a session starts in a Yishan terminal.

## Change or undo

Open **Settings → Agent → Memory** to see the entries of each scope. You can create, edit, delete and pin them (**Always in full**), and show superseded entries.

Every change is recorded with who made it: you, the agent, extraction or the daily tidy-up. Open **Change history** to undo a change. Changes made together, such as one tidy-up run, are undone together. History is kept for 90 days.

## From the command line

| Command | Does |
|---|---|
| `yishan memory list` | Lists entries. `--scope user` for personal, `--include-superseded` to show all |
| `yishan memory get <slug>` | Shows one entry |
| `yishan memory save` | Saves an entry: `--type`, `--title`, `--body` or `--file` |
| `yishan memory search <query>` | Searches entries |
| `yishan memory supersede <slug> --by <slug>` | Marks an entry as replaced |
| `yishan memory delete <slug>` | Deletes an entry |
| `yishan memory render` | Prints the block a new session would see |
| `yishan memory history` | Lists recorded changes |
| `yishan memory undo <batch-id>` | Undoes one batch of changes |

Commands default to the current project (`$YISHAN_PROJECT_ID` in a Yishan terminal); pass `--project-id` to choose another.
