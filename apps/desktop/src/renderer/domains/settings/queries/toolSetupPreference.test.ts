import { describe, expect, it } from "vitest";
import { toolSetupPreference } from "./toolSetupPreference";

describe("toolSetupPreference", () => {
  it("shows the setup until it is dismissed", () => {
    expect(toolSetupPreference.parse(undefined)).toEqual({ dismissed: false });
    expect(toolSetupPreference.parse({ dismissed: "yes" })).toEqual({ dismissed: false });
    expect(toolSetupPreference.parse({ dismissed: true })).toEqual({ dismissed: true });
  });
});
