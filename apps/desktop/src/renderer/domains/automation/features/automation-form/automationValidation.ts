import { parseTimeoutMinutes } from "../../schedule/scheduleRules";
import { DELEGATE_AGENTS, MAX_BRANCH_LENGTH, MAX_PROMPT_LENGTH, isKnownTrigger } from "../../triggers/triggerRules";
import type { AutomationDraft } from "./automationDraft";

const length = (value: string) => [...value.trim()].length;

/** An i18n key naming what is missing in the draft's action, or null when it is complete. */
export function actionProblem(draft: AutomationDraft): string | null {
  const prompt = draft.prompt.trim();
  switch (draft.actionKind) {
    case "agent_run":
      return prompt && length(prompt) <= MAX_PROMPT_LENGTH && parseTimeoutMinutes(draft.timeoutMinutes) !== null
        ? null
        : "automation.form.problem.prompt";
    case "delegate":
      if (!(DELEGATE_AGENTS as readonly string[]).includes(draft.agentKind))
        return "automation.form.problem.delegateAgent";
      if (length(draft.sourceBranch) > MAX_BRANCH_LENGTH) return "automation.form.problem.branch";
      return prompt && length(prompt) <= MAX_PROMPT_LENGTH ? null : "automation.form.problem.prompt";
    default:
      // An action this app does not know is kept as it is.
      return null;
  }
}

/** True when the draft's trigger has what it needs; a trigger this app does not know is kept as it is. */
function isTriggerComplete(draft: AutomationDraft): boolean {
  if (!isKnownTrigger(draft.triggerSource, draft.triggerType)) return true;
  if (draft.triggerSource === "webhook") return draft.hookIds.length > 0;
  return draft.triggerSource === "github" || Boolean(draft.cronExpression.trim());
}

/** True when the draft can be saved: the daemon would accept what the form sends. */
export function isDraftComplete(draft: AutomationDraft, projectId: string): boolean {
  return Boolean(draft.name.trim() && projectId && isTriggerComplete(draft) && actionProblem(draft) === null);
}
