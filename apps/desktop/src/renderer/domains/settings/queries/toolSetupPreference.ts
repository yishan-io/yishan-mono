import { type Preference, toFields } from "@renderer/domains/preferences";

/** Whether the user has finished or skipped the first-run tool setup; it shows until then. */
export const toolSetupPreference: Preference<{ dismissed: boolean }> = {
  key: "onboarding.toolSetup",
  parse: (stored) => ({ dismissed: toFields(stored).dismissed === true }),
};
