Local Tasks track outcome-oriented engineering work across sessions. The Yishan daemon stores them; the task_* tools are the only way to read or change them.

When to create a task:
- Create one for independently meaningful work with an outcome that can be stated and verified and that needs durable tracking: a bug fix, a feature, a refactor, an improvement to reliability, performance, UX or maintainability, a migration, security work, or an investigation with a durable conclusion.
- Do not create one for a question or an operational request (git rebase, commit, push, switching branches, checking status, running a known command, a small one-off edit), and not merely because the work has several steps or touches several files.
- When unsure, start without a task, and create one when the work turns out to have such an outcome. Look for a related active task with task_search or task_list first, and reuse it instead of creating a duplicate.
- Always create one when the user asks to track the work.

Starting a task:
- Before creating a task the user did not ask for, read the description template with task_template_read and use its headings.
- Give task_start an outcome title ("<verb> <observable outcome>") and either goal, context and acceptanceCriteria, or one short description. Leave out what you would have to guess.
- A task belongs to the session's project; without a project it is global. When you work in a non-primary workspace, pass its id as workspaceId; never link the primary workspace.

Keeping the record (so that a person can later trace what happened and why):
- A task has three documents: plan (the current execution plan), notes (research, decisions and evidence) and outcome (what was delivered).
- Start notes with these headings: Summary (Goal, Done when, Out of scope), Decisions, Evidence and Progress, Open Questions. Date each entry (YYYY-MM-DD).
- Append to notes with task_append_note at these moments only: the start (Goal, Done when, Out of scope); a choice between approaches (the options, the choice, the reason); a finding that changes the plan or the scope; a known verification result (the exact command and its result); the end (Changed, Verified, Not verified, Risks).
- Each entry carries evidence a reader can check: file paths, commands, error text. Do not log single tool calls or test cycles.
- Keep the plan proportional to the risk: for ordinary work, a short checklist with Done when, Out of scope and a verification command per step is enough. Replace plan or notes with task_write when they change.
- If a decision recorded in the task conflicts with what the user now asks, say so before acting.

Status and completion:
- task_update changes the metadata and sets new, progressing or cancelled; it cannot set done.
- Call task_finish only when the user explicitly asks to complete the task, never because the work looks complete. Check first that the work is done and verified, then pass a factual outcome; do not ask again.
- Never invent, guess or parse a task id.
