import { describe, expect, it, vi } from "vitest";
import { getProjectListPreferences, setProjectListPreferences } from "./projectListPreferences";

const preferences = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.get": preferences.get, "preferences.set": preferences.set });
});

describe("project list preferences", () => {
  it("loads persisted list preferences", async () => {
    preferences.get.mockResolvedValueOnce({
      found: true,
      value: { version: 1, by_project: { foldedProjectIds: ["project-2"] } },
    });

    const result = await getProjectListPreferences("org-1");

    expect(preferences.get).toHaveBeenCalledWith({ scope: "org-1", key: "project.navigator" });
    expect(result.by_project.foldedProjectIds).toEqual(["project-2"]);
  });

  it("falls back to an empty fold state when nothing is stored", async () => {
    preferences.get.mockResolvedValueOnce({ found: false });

    expect(await getProjectListPreferences("org-1")).toEqual({ version: 1, by_project: { foldedProjectIds: [] } });
  });

  it.each([null, {}, { version: 0 }, { by_project: {} }, { by_project: { foldedProjectIds: "p" } }])(
    "falls back to an empty fold state for a stored value of another shape (%j)",
    async (value) => {
      preferences.get.mockResolvedValueOnce({ found: true, value });

      expect(await getProjectListPreferences("org-1")).toEqual({ version: 1, by_project: { foldedProjectIds: [] } });
    },
  );

  it("persists list preferences with the org id", async () => {
    preferences.set.mockImplementationOnce(async ({ value }: { value: unknown }) => ({
      found: true,
      value,
    }));
    const value = { version: 1, by_project: { foldedProjectIds: ["project-1"] } };

    const result = await setProjectListPreferences("org-1", value);

    expect(preferences.set).toHaveBeenCalledWith({ scope: "org-1", key: "project.navigator", value });
    expect(result.by_project.foldedProjectIds).toEqual(["project-1"]);
  });
});
