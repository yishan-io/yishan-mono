import type { AutomationAction, AutomationTrigger } from "@yishan-io/core/daemon/generated";
import type { TFunction } from "i18next";
import { SOURCE_LABEL_KEYS, TRIGGER_LABEL_KEYS, isActionKind } from "./triggerRules";

/** The name of a trigger (its event type, for GitHub after its source); a type this app does not know is shown as unsupported. */
export function triggerTypeLabel(trigger: Pick<AutomationTrigger, "source" | "type">, t: TFunction): string {
  const key = TRIGGER_LABEL_KEYS[trigger.type];
  if (!key) return t("automation.trigger.unsupported", { name: trigger.type || trigger.source });
  return trigger.source === "github" ? `${t(SOURCE_LABEL_KEYS.github)} · ${t(key)}` : t(key);
}

/** The name of what an action does; an action kind this app does not know is shown as unsupported. */
export function describeAction(action: Pick<AutomationAction, "kind">, t: TFunction): string {
  return isActionKind(action.kind)
    ? t(`automation.action.kind.${action.kind}`)
    : t("automation.action.unsupported", { name: action.kind });
}
