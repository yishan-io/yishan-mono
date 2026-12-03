import { describe, expect, it } from "vitest";
import { chatPreference } from "./chatPreference";

describe("chatPreference", () => {
  it("reads the stored default model, slashes included", () => {
    const defaultModel = { provider: "openrouter", modelId: "anthropic/claude-sonnet-4" };

    expect(chatPreference.parse({ width: "full", defaultModel })).toEqual({ width: "full", defaultModel });
  });

  it.each([undefined, null, "openai/gpt-5", {}, { provider: "openai" }, { provider: "", modelId: "gpt-5" }])(
    "has no default model for %j",
    (defaultModel) => {
      expect(chatPreference.parse({ defaultModel })).toEqual({ width: "fixed", defaultModel: undefined });
    },
  );
});
