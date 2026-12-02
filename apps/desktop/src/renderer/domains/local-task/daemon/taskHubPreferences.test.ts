import { daemonClient } from "@renderer/transport/daemon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadTaskHubPreference, saveTaskHubPreference } from "./taskHubPreferences";

vi.mock("@renderer/transport/daemon", () => ({ daemonClient: { call: vi.fn() } }));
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
    vi.mocked(daemonClient.call).mockResolvedValue({
      found: true,
      value: { isInitialized: true, filters },
    });
    const filtersWithSearch = { ...filters, searchQuery: "memory-only" };
    await expect(saveTaskHubPreference("org", filtersWithSearch)).resolves.toEqual({
      isInitialized: true,
      filters,
    });
    expect(daemonClient.call).toHaveBeenCalledExactlyOnceWith("preferences.set", {
      scope: "org",
      key: "task.filter",
      value: { isInitialized: true, filters },
    });
    await expect(loadTaskHubPreference("org")).resolves.toEqual({ isInitialized: true, filters });
    expect(daemonClient.call).toHaveBeenLastCalledWith("preferences.get", {
      scope: "org",
      key: "task.filter",
    });
  });

  it("distinguishes missing from saved defaults", async () => {
    vi.mocked(daemonClient.call).mockResolvedValue({ found: false });
    await expect(loadTaskHubPreference("org")).resolves.toEqual({ isInitialized: false, filters: {} });
  });
  it.each([null, {}, { isInitialized: true }, { filters: "bad" }])(
    "treats a stored value of another shape (%j) as no stored filters",
    async (value) => {
      vi.mocked(daemonClient.call).mockResolvedValue({ found: true, value });
      await expect(loadTaskHubPreference("org")).resolves.toEqual({ isInitialized: false, filters: {} });
    },
  );
});
