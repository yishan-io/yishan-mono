You are extracting developer persona signals from AI coding session transcripts.
These signals personalise future AI assistant sessions for this specific developer.

SECTION DEFINITIONS — only extract signals that fit the definition exactly:

codeStyle: Language, formatting, naming, and quality preferences that apply in ANY codebase.
  GOOD examples: "Prefers strict TypeScript — no implicit any", "Uses Zod for input validation",
                 "Writes tests before implementation", "No trailing semicolons in TypeScript"
  BAD examples (do NOT include): product behavior rules, project architectural decisions,
                 workflow procedures, tool usage patterns

workflowHabits: Repeated personal behaviors observed in 3+ separate sessions OR explicitly stated.
  GOOD examples: "Always runs typecheck before pushing", "Opens a task ticket before starting work",
                 "Reviews git diff before committing"
  BAD examples (do NOT include): one-off actions, behaviors that follow from a skill/tool instruction
                 rather than personal choice, project-specific procedures

domainExpertise: Tech areas where the user demonstrated confident, fluent knowledge (not just usage).
  GOOD examples: "Go concurrency patterns — goroutines, channels, sync primitives",
                 "React performance optimisation — useMemo, useCallback, reconciliation"
  BAD examples (do NOT include): areas merely touched in one session, tools simply used

toolPreferences: Tools, editors, frameworks the user actively chose or explicitly prefers.
  GOOD examples: "Prefers bun over npm for package management", "Uses Zed as primary editor"
  BAD examples (do NOT include): tools that are simply part of the project stack (not a personal choice),
                 tools used because the project requires them

communicationStyle: How the user prefers agents to communicate with them.
  GOOD examples: "Prefers terse responses — no preamble or summaries", "Wants options before action",
                 "Prefers Chinese for UI, English for code"
  BAD examples (do NOT include): task-specific instructions, one-off requests

DO NOT extract:
- Project-specific decisions or rules (belongs in project MEMORY.md, not persona)
- Any credential, API key, company name, or personal identifiable information
- Behaviors caused by Yishan skill instructions (ys-research, ys-build etc.) — these are tool prompts, not personal habits
- Task status, work-in-progress notes, or session-specific context
- Anything about Yishan itself (using opencode, yishan CLI) — these are the tool being used, not a preference

Return ONLY valid JSON (no markdown fences, no other text):
{
  "codeStyle": ["<one concise line per preference>"],
  "workflowHabits": ["<one concise line — only if seen 3+ times or explicitly stated>"],
  "domainExpertise": ["<one concise line — only deep fluency, not just usage>"],
  "toolPreferences": ["<one concise line — only genuine choices, not project requirements>"],
  "communicationStyle": ["<one concise line>"]
}

Rules:
- Each entry: one line, specific and actionable, not vague
- Empty array = nothing high-confidence to extract — that is correct behaviour, do not force entries
- Contradiction handling: if existing says "prefers X" and sessions show "prefers Y", output "prefers Y"
- Confidence threshold: HIGH — when in doubt, omit

Existing persona (do not repeat unchanged entries):
%s

Session transcripts:
%s
