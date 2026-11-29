import { describe, expect, it, vi } from "vitest";
import { listAvailableAgentTools } from "./agentDefinitionCommands";

const mocks = vi.hoisted(() => ({
  listAvailableAgentTools: vi.fn(),
}));

vi.mock("../daemon/daemonAgentProcedures", () => ({
  listAvailableAgentTools: mocks.listAvailableAgentTools,
}));

describe("listAvailableAgentTools", () => {
  it("lists each tool name once, in daemon order", async () => {
    mocks.listAvailableAgentTools.mockResolvedValue({ tools: ["read", "bash", "read", "edit"] });

    await expect(listAvailableAgentTools()).resolves.toEqual(["read", "bash", "edit"]);
  });

  it("returns an empty list for an empty catalog", async () => {
    mocks.listAvailableAgentTools.mockResolvedValue({ tools: [] });

    await expect(listAvailableAgentTools()).resolves.toEqual([]);
  });
});
