import type { Automation } from "@yishan-io/core/daemon/generated";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { computeNextRunEstimate, describeCronExpression } from "../../schedule/scheduleDisplay";
import { parseTimeoutMinutes, toCronExpression } from "../../schedule/scheduleRules";
import { type AutomationDraft, initialDraft } from "./automationDraft";

/** State of the automation form, shared with its field groups. */
export type AutomationForm = ReturnType<typeof useAutomationForm>;

/** Draft of a new automation, or of an edit to `automation`, with its schedule preview. */
export function useAutomationForm(automation: Automation | undefined, defaultProjectId: string) {
  const { t } = useTranslation();
  const [initial] = useState(() => initialDraft(automation, defaultProjectId));
  const [draft, setDraft] = useState(initial);

  const update = (patch: Partial<AutomationDraft>) =>
    setDraft((previous) => {
      const next = { ...previous, ...patch };
      // Model ids belong to one agent: a new agent starts from its default model.
      if (patch.agentKind !== undefined && patch.agentKind !== previous.agentKind && patch.model === undefined) {
        next.model = "";
      }
      if (next.scheduleType === "custom") return next;
      return { ...next, cronExpression: toCronExpression(next.scheduleType, next.scheduleTime, next.weeklyDay) };
    });

  const nextRunEstimate = useMemo(() => {
    try {
      return computeNextRunEstimate(draft.cronExpression, draft.timezone || "UTC");
    } catch {
      return null;
    }
  }, [draft.cronExpression, draft.timezone]);
  const cronDescription = describeCronExpression(draft.cronExpression, t);

  const timeoutMinutes = parseTimeoutMinutes(draft.timeoutMinutes);

  return { draft, initial, isEdit: automation !== undefined, update, nextRunEstimate, cronDescription, timeoutMinutes };
}
