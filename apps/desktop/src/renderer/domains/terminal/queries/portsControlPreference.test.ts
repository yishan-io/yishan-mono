import { describe, expect, it } from "vitest";
import { portsControlPreference } from "./portsControlPreference";

describe("portsControlPreference", () => {
  it("is on unless it holds isEnabled: false", () => {
    expect(portsControlPreference.parse(undefined)).toEqual({ isEnabled: true });
    expect(portsControlPreference.parse(null)).toEqual({ isEnabled: true });
    expect(portsControlPreference.parse({ isEnabled: false })).toEqual({ isEnabled: false });
  });
});
