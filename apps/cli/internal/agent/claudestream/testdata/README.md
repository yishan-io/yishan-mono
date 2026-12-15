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
| `side_question.jsonl` | `side_question` twice while a `Bash` call runs, the second with `history`; then a turn that shows the conversation does not know (see below) |
| `compact.jsonl` | `/compact` sent as a user message |
| `auto_mode.jsonl` | `--permission-mode auto` (see below): `git status` runs unasked, `git log` asks via `can_use_tool`, answered `deny` |
| `background_bash.jsonl` | three `Bash` calls with `run_in_background` (see below): one fails, one completes, one is stopped with `TaskStop`, all inside the turn |
| `background_bash_late.jsonl` | a `run_in_background` `Bash` call that ends after the turn; the CLI starts a turn of its own to report it |
| `stop_background_bash.jsonl` | a `run_in_background` `Bash` call (`sleep 300`) that the host stops after the turn with a `stop_task` control request (`task_id`): `task_updated` `killed`, `task_notification` `stopped`, then an empty success reply |
| `transcript/background-bash.jsonl` | the transcript records of the `background_bash` session (user, assistant and `queue-operation` only) |

`auto_mode.jsonl` was recorded later, with Claude Code 2.1.345 on 2026-12-11,
adding `--permission-mode auto`. The repo's `.claude/settings.json` held an ask
rule `Bash(git log:*)`, so one command still asks while the auto-mode
classifier approves the other (`permission_decision.reason_type: classifier`).
Its ids use the fake range from 901 up.

`side_question.jsonl` was recorded with Claude Code 2.1.346 on 2026-12-13, with
`--allowedTools 'Bash(sleep:*)' 'Bash(echo:*)'`. Its initialize reply and init
lines are those of `plain_turn`, and its rate-limit line is left out. Its ids use
the fake range from 951 up. Seen in the same probe: `control_cancel_request` ends
a side question with the error code `side_question_cancelled`; an unknown subtype
answers `unsupported_request`; two side questions run at once; one works right
after `--resume`, before any turn, and after `/compact`, where it still knew
the first messages.

`background_bash.jsonl` and `background_bash_late.jsonl` were recorded with
Claude Code 2.1.346 on 2026-12-15, with `--allowedTools Bash TaskStop TaskOutput`.
Their initialize reply and init lines are those of `plain_turn` (with their own
session ids), and rate-limit lines are left out. Their ids use the fake range
from 1001 up (`stop_background_bash.jsonl`, recorded the same day with
`--allowedTools Bash`: from 1201 up); task ids (such as `bs8pv1yrs`) are the CLI's own. A task's output
file sits under `/tmp/claude/-work-repo/`. In the transcript, every end is a
`queue-operation` `enqueue` record holding a `<task-notification>`, except the
`TaskStop` kill, which only the `TaskStop` result tells of.

Scrubbing: the account block, organization uuid, home and scratch paths,
email, user name, pid, socket path and rate-limit numbers are replaced with
placeholders. UUIDs and API message/request ids map to stable fake values
(the same real id gets the same fake id in every file, so `resume` keeps the
`two_turns` session id). Streamed deltas were scrubbed as whole strings, so a
replaced path sits in its first chunk and the later chunks of it are empty.
The per-user command, skill, agent and plugin lists are cut to a few built-ins.
