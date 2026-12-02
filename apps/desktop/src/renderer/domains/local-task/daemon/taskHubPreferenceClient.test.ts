import { call } from "@renderer/transport/daemon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { taskHubPreferenceClient } from "./taskHubPreferenceClient";

vi.mock("@renderer/transport/daemon", () => ({ call: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
describe("Task Hub preference boundary", () => {
  it("roundtrips only filters over an independent scope and preserves empty arrays", async () => {
    const filters = {
      projectId: "project",
      workspaceId: "workspace",
      status: ["done" as const],
      priority: "high" as const,
      tags: [],
      tagIds: [],
    };
    vi.mocked(call).mockResolvedValue({
      found: true,
      value: { isInitialized: true, filters },
    });
    const filtersWithSearch = { ...filters, searchQuery: "memory-only" };
    await expect(taskHubPreferenceClient.save("org", filtersWithSearch)).resolves.toEqual({
      isInitialized: true,
      filters,
    });
    expect(call).toHaveBeenCalledExactlyOnceWith("preferences.set", {
      scope: "org",
      key: "task.filter",
      value: { isInitialized: true, filters },
    });
    await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: true, filters });
    expect(call).toHaveBeenLastCalledWith("preferences.get", {
      scope: "org",
      key: "task.filter",
    });
  });

  it("distinguishes missing from saved defaults", async () => {
    vi.mocked(call).mockResolvedValue({ found: false });
    await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: false, filters: {} });
  });
  it.each([null, {}, { isInitialized: true }, { filters: "bad" }])(
    "treats a stored value of another shape (%j) as no stored filters",
    async (value) => {
      vi.mocked(call).mockResolvedValue({ found: true, value });
      await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: false, filters: {} });
    },
  );
});
