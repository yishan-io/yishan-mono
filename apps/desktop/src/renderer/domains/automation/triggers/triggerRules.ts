/**
 * What a trigger or an action of an automation can be: the kinds the form can set up and the checks the daemon makes (`apps/cli/internal/automation/definition.go`), so the form can show a problem
 * before saving.
 */

export type TriggerSource = "schedule";

/** A trigger the form can set up: its event source and the event type. */
export type TriggerChoice = { source: TriggerSource; type: string };

/** The triggers the form offers, in menu order. */
export const TRIGGER_CHOICES: readonly TriggerChoice[] = [{ source: "schedule", type: "schedule.due" }];

/** i18n keys of the trigger types, by event type (the type has dots, so it cannot be part of a key). */
export const TRIGGER_LABEL_KEYS: Record<string, string> = {
  "schedule.due": "automation.trigger.schedule",
};

/** The agents a delegate action can start (a new workspace runs the Yishan agent or Claude Code). */
export const DELEGATE_AGENTS = ["ys", "claude"] as const;

export type ActionKind = "agent_run" | "delegate" | "notify";

/** The actions the form offers, in menu order. */
export const ACTION_KINDS: readonly ActionKind[] = ["agent_run", "delegate", "notify"];

/** The branch a delegated workspace starts from when the field is empty. */
export const DEFAULT_SOURCE_BRANCH = "main";

/** Field limits of the daemon. */
export const MAX_PROMPT_LENGTH = 4096;
export const MAX_BRANCH_LENGTH = 200;
export const MAX_TITLE_LENGTH = 200;
export const MAX_MESSAGE_LENGTH = 1000;

/** True when the form can set up this trigger source and type. */
export function isKnownTrigger(source: string, type: string): boolean {
  return TRIGGER_CHOICES.some((choice) => choice.source === source && choice.type === type);
}

export function isActionKind(kind: string): kind is ActionKind {
  return (ACTION_KINDS as readonly string[]).includes(kind);
}
