import { type Preference, toFields } from "@renderer/domains/preferences";

/**
 * Whether the title bar shows the usage monitor. The daemon reads this key too, and stops
 * polling usage while it is off; it is on unless it holds isEnabled: false.
 */
export const usageMonitorPreference: Preference<{ isEnabled: boolean }> = {
  key: "subscriptionUsage.settings",
  parse: (stored) => ({ isEnabled: toFields(stored).isEnabled !== false }),
};
