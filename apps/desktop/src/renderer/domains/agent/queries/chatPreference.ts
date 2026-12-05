import { type Preference, toFields } from "@renderer/domains/preferences";

/** Whether chat content keeps to a readable column or spans its pane. */
export type ChatWidth = "fixed" | "full";

export const chatPreference: Preference<{ width: ChatWidth }> = {
  key: "agentChat.settings",
  parse: (stored) => ({ width: toFields(stored).width === "full" ? "full" : "fixed" }),
};
