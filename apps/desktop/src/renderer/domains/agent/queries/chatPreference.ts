import { type Preference, toFields } from "@renderer/domains/preferences";

/** Whether chat content keeps to a readable column or spans its pane. */
export type ChatWidth = "fixed" | "full";

/**
 * The agent chat settings. The daemon reads promptSuggestions too: while it is off, no chat asks a model for the
 * user's next prompt. It is off unless it holds true, as each suggestion costs a request.
 */
export const chatPreference: Preference<{ width: ChatWidth; promptSuggestions: boolean }> = {
  key: "agentChat.settings",
  parse: (stored) => {
    const fields = toFields(stored);
    return { width: fields.width === "full" ? "full" : "fixed", promptSuggestions: fields.promptSuggestions === true };
  },
};
