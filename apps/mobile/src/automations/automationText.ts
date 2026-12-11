import { describeSchedule } from "@yishan-io/core/automation";
import type { AutomationAction, AutomationScheduleSettings, AutomationTrigger } from "@yishan-io/core/daemon/generated";
import type { TFunction } from "i18next";

/** The texts of the trigger types, by event type (a type has dots, so it cannot be part of a key). */
const TRIGGER_LABEL_KEYS: Record<string, string> = { "schedule.due": "automations.trigger.schedule" };

/** When a schedule fires, in plain words; one with no simple description shows its cron expression. */
export function scheduleText(schedule: Pick<AutomationScheduleSettings, "cronExpression">, t: TFunction): string {
  const description = describeSchedule(schedule.cronExpression);
  switch (description.kind) {
    case "custom":
      return `${t("automations.schedule.custom")} (${schedule.cronExpression})`;
    case "hourly":
      return t("automations.schedule.hourly");
    case "weekly":
      return t("automations.schedule.weekly", {
        day: t(`automations.weekdays.${description.weekday}`),
        time: description.time,
      });
    default:
      return t(`automations.schedule.${description.kind}`, { time: description.time });
  }
}

/** What starts an automation: its schedule, else the trigger's name, which may be one this app does not know. */
export function triggerText(trigger: AutomationTrigger, t: TFunction): string {
  if (trigger.schedule) return scheduleText(trigger.schedule, t);
  const key = TRIGGER_LABEL_KEYS[trigger.type];
  return key ? t(key) : t("automations.trigger.unsupported", { name: trigger.type || trigger.source });
}

/** What an automation does; a kind this app does not know is named as it came. */
export function actionText(action: Pick<AutomationAction, "kind">, t: TFunction): string {
  return t(`automations.action.kind.${action.kind}`, {
    defaultValue: t("automations.action.unsupported", { name: action.kind }),
  });
}

/** A setting of an action: which label it has and its text. */
export type ActionField = { key: string; text: string };

/** The settings of an action that have a text, in reading order; none for a kind this app does not know. */
export function actionFields({ agentRun, delegate, notify }: AutomationAction): ActionField[] {
  const fields: [string, string | null | undefined][] = [
    ["agent", agentRun?.agentKind ?? delegate?.agentKind],
    ["model", agentRun?.model ?? delegate?.model],
    ["sourceBranch", delegate?.sourceBranch],
    ["command", agentRun?.command],
    ["prompt", agentRun?.prompt ?? delegate?.prompt],
    ["notifyTitle", notify?.title],
    ["notifyMessage", notify?.message],
  ];
  return fields.flatMap(([key, text]) => (text ? [{ key, text }] : []));
}
