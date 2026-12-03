import { type Preference, toFields } from "@renderer/domains/preferences";

/** Whether chat content keeps to a readable column or spans its pane. */
export type ChatWidth = "fixed" | "full";

/** The model a new chat starts with; `modelId` is Pi's exact id, including any slashes. */
export type DefaultModel = { provider: string; modelId: string };

export const chatPreference: Preference<{ width: ChatWidth; defaultModel?: DefaultModel }> = {
  key: "agentChat.settings",
  parse: (stored) => {
    const fields = toFields(stored);
    return { width: fields.width === "full" ? "full" : "fixed", defaultModel: parseDefaultModel(fields.defaultModel) };
  },
};

function parseDefaultModel(stored: unknown): DefaultModel | undefined {
  const { provider, modelId } = toFields(stored);
  return typeof provider === "string" && provider && typeof modelId === "string" && modelId
    ? { provider, modelId }
    : undefined;
}
