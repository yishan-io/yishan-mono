import { describe, expect, it } from "vitest";
import { chatPreference } from "./chatPreference";

describe("chatPreference", () => {
  it("reads the stored width", () => {
    expect(chatPreference.parse({ width: "full" })).toEqual({ width: "full" });
  });

  it.each([undefined, null, "full", {}, { width: "wide" }])("keeps a fixed width for %j", (stored) => {
    expect(chatPreference.parse(stored)).toEqual({ width: "fixed" });
  });
});
