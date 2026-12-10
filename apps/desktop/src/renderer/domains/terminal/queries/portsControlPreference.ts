import { type Preference, toFields } from "@renderer/domains/preferences";

/**
 * Whether the title bar shows the ports control. The daemon reads this key too, and stops its
 * periodic port scan while it is off; it is on unless it holds isEnabled: false.
 */
export const portsControlPreference: Preference<{ isEnabled: boolean }> = {
  key: "terminal.ports.settings",
  parse: (stored) => ({ isEnabled: toFields(stored).isEnabled !== false }),
};
