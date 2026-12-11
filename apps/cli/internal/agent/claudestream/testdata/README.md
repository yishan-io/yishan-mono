# Claude stream-json fixtures

Recorded with Claude Code 2.1.341 on 2026-12-10, model `haiku`, in a throwaway
git repo (`/work/repo` after scrubbing) holding `notes.txt` (`alpha`, `beta`,
`gamma`) and `README.md`. The process ran as:

```
claude -p --input-format stream-json --output-format stream-json --verbose \
  --include-partial-messages --permission-prompt-tool stdio --model haiku \
  --setting-sources project,local --strict-mcp-config [--resume <id>]
```

Each line is `{"dir":"send"|"recv","msg":<one stream-json line>}`: `send` is
what the host wrote to stdin, `recv` what `claude` wrote to stdout. Every
session starts with an `initialize` control request.

| File | Scenario |
|---|---|
| `plain_turn.jsonl` | one text turn |
| `two_turns.jsonl` | two turns in one process |
| `resume.jsonl` | `--resume` of the `two_turns` session in a new process |
| `tool_call.jsonl` | a `Read` call that needs no permission |
| `permission_denied.jsonl` | `can_use_tool` for `Bash`, answered `deny` |
| `ask_user_question.jsonl` | `AskUserQuestion` via `can_use_tool`, answered with `updatedInput.answers` |
| `interrupt.jsonl` | `interrupt` mid-stream, then one more turn |
| `set_model.jsonl` | `set_model` between turns, then `set_permission_mode` and `set_max_thinking_tokens` |
| `subagent.jsonl` | an `Agent` sub-agent (runs in the background, then wakes the main thread) |
| `compact.jsonl` | `/compact` sent as a user message |
| `auto_mode.jsonl` | `--permission-mode auto` (see below): `git status` runs unasked, `git log` asks via `can_use_tool`, answered `deny` |

`auto_mode.jsonl` was recorded later, with Claude Code 2.1.345 on 2026-12-11,
adding `--permission-mode auto`. The repo's `.claude/settings.json` held an ask
rule `Bash(git log:*)`, so one command still asks while the auto-mode
classifier approves the other (`permission_decision.reason_type: classifier`).
Its ids use the fake range from 901 up.

Scrubbing: the account block, organization uuid, home and scratch paths,
email, user name, pid, socket path and rate-limit numbers are replaced with
placeholders. UUIDs and API message/request ids map to stable fake values
(the same real id gets the same fake id in every file, so `resume` keeps the
`two_turns` session id). Streamed deltas were scrubbed as whole strings, so a
replaced path sits in its first chunk and the later chunks of it are empty.
The per-user command, skill, agent and plugin lists are cut to a few built-ins.
