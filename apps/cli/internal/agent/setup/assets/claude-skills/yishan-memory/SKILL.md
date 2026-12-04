---
name: yishan-memory
description: Use when you need durable Yishan project memory: search past decisions or read `.my-context/` files with the `yishan memory` CLI.
---

# Yishan Memory

Durable project memory lives in `.my-context/`. Use the `yishan memory` CLI to find and read it.

## Commands

- `yishan memory search "<1-3 keywords>" --output json [--project-id <id>] [--limit N]`: search the memory index. Search is read-only and never rebuilds the index.
- `yishan memory read <path> [--project-root <dir>]`: read one file under `.my-context/`. The path is relative to `.my-context/` and cannot leave it.
- `yishan memory reconcile`: rebuild the index.

## When to search

Search before you change structure, reopen a past decision, or ask the user to repeat project history. Use few, specific keywords. Read the file a result points to before you rely on its snippet.

## Failure handling

- Exit code 5 means a path outside `.my-context/`. Do not try to work around it.
- If `.my-context/` is missing, tell the user. Do not create a project root on your own.
