import { describe, expect, it } from "vitest";
import { chatPreference } from "./chatPreference";

describe("chatPreference", () => {
  it("reads the stored settings", () => {
    expect(chatPreference.parse({ width: "full", promptSuggestions: true })).toEqual({
      width: "full",
      promptSuggestions: true,
    });
  });

  it.each([undefined, null, "full", {}, { width: "wide", promptSuggestions: "yes" }])(
    "falls back to a fixed width without prompt suggestions for %j",
    (stored) => {
      expect(chatPreference.parse(stored)).toEqual({ width: "fixed", promptSuggestions: false });
    },
  );
});
