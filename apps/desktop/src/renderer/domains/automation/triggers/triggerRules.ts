/**
 * What a trigger or an action of an automation can be: the kinds the form can set up and the checks the daemon makes (`apps/cli/internal/automation/definition.go`), so the form can show a problem
 * before saving.
 */

export type TriggerSource = "schedule" | "webhook" | "github";

/** A trigger the form can set up: its event source and the event type. */
export type TriggerChoice = { source: TriggerSource; type: string };

/** The GitHub events that can start an automation, in menu order. */
export const GITHUB_TRIGGER_TYPES = [
  "github.pr.opened",
  "github.pr.merged",
  "github.pr.review_submitted",
  "github.pr.review_comment",
  "github.comment.created",
  "github.issue.opened",
  "github.issue.labeled",
  "github.ci.failed",
] as const;

/** The trigger sources the form offers, in menu order, each with the event type it starts from. */
export const TRIGGER_CHOICES: readonly TriggerChoice[] = [
  { source: "schedule", type: "schedule.due" },
  { source: "webhook", type: "webhook.received" },
  { source: "github", type: GITHUB_TRIGGER_TYPES[0] },
];

/** i18n keys of the trigger sources. */
export const SOURCE_LABEL_KEYS: Record<TriggerSource, string> = {
  schedule: "automation.trigger.schedule",
  webhook: "automation.trigger.webhook",
  github: "automation.trigger.github",
};

/** i18n keys of the trigger types, by event type (the type has dots, so it cannot be part of a key). */
export const TRIGGER_LABEL_KEYS: Record<string, string> = {
  "schedule.due": "automation.trigger.schedule",
  "webhook.received": "automation.trigger.webhook",
  "github.pr.opened": "automation.trigger.githubEvent.prOpened",
  "github.pr.merged": "automation.trigger.githubEvent.prMerged",
  "github.pr.review_submitted": "automation.trigger.githubEvent.reviewSubmitted",
  "github.pr.review_comment": "automation.trigger.githubEvent.reviewComment",
  "github.comment.created": "automation.trigger.githubEvent.commentCreated",
  "github.issue.opened": "automation.trigger.githubEvent.issueOpened",
  "github.issue.labeled": "automation.trigger.githubEvent.issueLabeled",
  "github.ci.failed": "automation.trigger.githubEvent.ciFailed",
};

/** The filters of a GitHub trigger, by their name in the request. */
export type GitHubFilter = "labels" | "branches" | "senders";

/** The filters a GitHub event can have: a failed workflow run has a branch, every other event has labels. */
export function githubFiltersOf(type: string): readonly GitHubFilter[] {
  return type === "github.ci.failed" ? ["branches", "senders"] : ["labels", "senders"];
}

/** The agents a delegate action can start (a new workspace runs the Yishan agent or Claude Code). */
export const DELEGATE_AGENTS = ["ys", "claude"] as const;

export type ActionKind = "agent_run" | "delegate";

/** The actions this app knows, in menu order. */
export const ACTION_KINDS: readonly ActionKind[] = ["agent_run", "delegate"];

/**
 * The actions a trigger can start. An event from outside never starts an agent in the project's own checkout, where
 * it would run without asking for permissions.
 */
export function actionKindsFor(triggerSource: string): readonly ActionKind[] {
  return triggerSource === "schedule" ? ACTION_KINDS : ACTION_KINDS.filter((kind) => kind !== "agent_run");
}

/** The branch a delegated workspace starts from when the field is empty. */
export const DEFAULT_SOURCE_BRANCH = "main";

/** Field limits of the daemon. */
export const MAX_PROMPT_LENGTH = 4096;
export const MAX_BRANCH_LENGTH = 200;

/** An event type, a label or a GitHub user a trigger is limited to. */
export const MAX_FILTER_VALUE_LENGTH = 100;

/** A branch a trigger is limited to. */
export const MAX_REF_LENGTH = 255;

/** True when the form can set up this trigger source and type. */
export function isKnownTrigger(source: string, type: string): boolean {
  if (source === "github") return (GITHUB_TRIGGER_TYPES as readonly string[]).includes(type);
  return TRIGGER_CHOICES.some((choice) => choice.source === source && choice.type === type);
}

export function isActionKind(kind: string): kind is ActionKind {
  return (ACTION_KINDS as readonly string[]).includes(kind);
}
