import { describe, expect, it } from "vitest";
import { getAgentIconPresentation } from "./agentIconPresentation";

describe("getAgentIconPresentation", () => {
  it("returns null for an unknown agent kind", () => {
    expect(getAgentIconPresentation("unknown" as never, "tabMenu")).toBeNull();
  });
});
