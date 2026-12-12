import type {
  AutomationActionInput,
  AutomationActionPatch,
  AutomationCreateParams,
  AutomationTriggerInput,
  AutomationUpdateParams,
} from "@yishan-io/core/daemon/generated";
import { parseTimeoutMinutes } from "../../schedule/scheduleRules";
import { type ActionKind, githubFiltersOf, isActionKind, isKnownTrigger } from "../../triggers/triggerRules";
import type { AutomationDraft } from "./automationDraft";

function scheduleOf(draft: AutomationDraft) {
  return {
    cronExpression: draft.cronExpression.trim(),
    timezone: draft.timezone.trim() || "UTC",
    catchUp: draft.catchUp,
  };
}

/** The trigger a draft sets up; undefined for a trigger this app does not know (it cannot be sent). */
export function triggerOf(draft: AutomationDraft): AutomationTriggerInput | undefined {
  if (!isKnownTrigger(draft.triggerSource, draft.triggerType)) return undefined;
  const { triggerSource: source, triggerType: type, hookIds, eventTypes } = draft;
  if (source === "webhook") return { source, filters: { hookIds, eventTypes } };
  if (source !== "github") return { source, schedule: scheduleOf(draft) };
  return { source, type, filters: Object.fromEntries(githubFiltersOf(type).map((name) => [name, draft[name]])) };
}

/** The settings of the draft's action, as the daemon takes them; the agent run is a full field set. */
function actionOf(draft: AutomationDraft, timeoutMinutes: number, kind: ActionKind): AutomationActionInput {
  const prompt = draft.prompt.trim();
  switch (kind) {
    case "agent_run":
      return {
        kind,
        agentRun: {
          agentKind: draft.agentKind,
          prompt,
          model: draft.model || undefined,
          timeoutSeconds: timeoutMinutes * 60,
        },
      };
    case "delegate":
      return {
        kind,
        delegate: {
          agentKind: draft.agentKind,
          prompt,
          model: draft.model || undefined,
          sourceBranch: draft.sourceBranch.trim() || undefined,
        },
      };
  }
}

/** The action a draft sets up; undefined for an action this app does not know (it cannot be sent). */
export function actionInputOf(draft: AutomationDraft, timeoutMinutes: number): AutomationActionInput | undefined {
  return isActionKind(draft.actionKind) ? actionOf(draft, timeoutMinutes, draft.actionKind) : undefined;
}

/** The create request of a draft, or null when its trigger or action is not one this app knows. Automations always run on this machine (`nodeId`). */
export function toCreateParams(
  draft: AutomationDraft,
  projectId: string,
  nodeId: string,
  timeoutMinutes: number,
): AutomationCreateParams | null {
  const trigger = triggerOf(draft);
  const action = actionInputOf(draft, timeoutMinutes);
  if (!trigger || !action) return null;
  return { projectId, nodeId, name: draft.name.trim(), trigger, action };
}

function actionPatchOf(draft: AutomationDraft, timeoutMinutes: number): AutomationActionPatch | undefined {
  const action = actionInputOf(draft, timeoutMinutes);
  // An empty model clears it, so the agent's default runs.
  if (action?.agentRun) return { ...action, agentRun: { ...action.agentRun, model: draft.model || null } };
  return action;
}

/**
 * The update request of a draft: the name, and the trigger and the action only when they differ from the saved
 * ones in `initial`, so an automation with a trigger or action this app does not know keeps it.
 */
export function toUpdateParams(
  draft: AutomationDraft,
  initial: AutomationDraft,
  timeoutMinutes: number,
): Omit<AutomationUpdateParams, "automationId"> {
  const params: Omit<AutomationUpdateParams, "automationId"> = { name: draft.name.trim() };
  const trigger = triggerOf(draft);
  if (trigger && JSON.stringify(trigger) !== JSON.stringify(triggerOf(initial))) params.trigger = trigger;
  const action = actionPatchOf(draft, timeoutMinutes);
  const initialTimeout = parseTimeoutMinutes(initial.timeoutMinutes) ?? timeoutMinutes;
  if (action && JSON.stringify(action) !== JSON.stringify(actionPatchOf(initial, initialTimeout))) {
    params.action = action;
  }
  return params;
}
