import { request } from "@renderer/rpc";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { taskHubPreferenceClient } from "./taskHubPreferenceClient";

vi.mock("@renderer/rpc/client", async () =>
  (await import("@renderer/rpc/clientMock.testUtils")).withTypedCall({ request: vi.fn() }),
);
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
    vi.mocked(request).mockResolvedValue({
      found: true,
      value: { isInitialized: true, filters },
    });
    const filtersWithSearch = { ...filters, searchQuery: "memory-only" };
    await expect(taskHubPreferenceClient.save("org", filtersWithSearch)).resolves.toEqual({
      isInitialized: true,
      filters,
    });
    expect(request).toHaveBeenCalledExactlyOnceWith("preferences.set", {
      scope: "org",
      key: "task.filter",
      value: { isInitialized: true, filters },
    });
    await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: true, filters });
    expect(request).toHaveBeenLastCalledWith("preferences.get", {
      scope: "org",
      key: "task.filter",
    });
  });

  it("distinguishes missing from saved defaults", async () => {
    vi.mocked(request).mockResolvedValue({ found: false });
    await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: false, filters: {} });
  });
  it.each([null, {}, { isInitialized: true }, { filters: "bad" }])(
    "treats a stored value of another shape (%j) as no stored filters",
    async (value) => {
      vi.mocked(request).mockResolvedValue({ found: true, value });
      await expect(taskHubPreferenceClient.load("org")).resolves.toEqual({ isInitialized: false, filters: {} });
    },
  );
});
