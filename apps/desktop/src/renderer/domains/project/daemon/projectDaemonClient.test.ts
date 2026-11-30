import type { DaemonRequest } from "@renderer/rpc";
import { describe, expect, it, vi } from "vitest";
import { DaemonProjectClient } from "./projectDaemonClient";

/** Test doubles answer whatever the daemon would; the client trusts the shape. */
const asRequest = (invoke: unknown) => invoke as DaemonRequest;

describe("DaemonProjectClient", () => {
  it("loads persisted list preferences", async () => {
    const invoke = vi.fn(async () => ({
      found: true,
      value: {
        version: 1,
        by_project: { foldedProjectIds: ["project-2"] },
      },
    }));

    const client = new DaemonProjectClient(asRequest(invoke));
    const preferences = await client.getListPreferences("org-1");

    expect(invoke).toHaveBeenCalledWith("preferences.get", { scope: "org-1", key: "project.navigator" });
    expect(preferences.by_project.foldedProjectIds).toEqual(["project-2"]);
  });

  it("falls back to an empty fold state when nothing is stored", async () => {
    const client = new DaemonProjectClient(asRequest(vi.fn(async () => ({ found: false }))));

    expect(await client.getListPreferences("org-1")).toEqual({ version: 1, by_project: { foldedProjectIds: [] } });
  });

  it.each([null, {}, { version: 0 }, { by_project: {} }, { by_project: { foldedProjectIds: "p" } }])(
    "falls back to an empty fold state for a stored value of another shape (%j)",
    async (value) => {
      const client = new DaemonProjectClient(asRequest(vi.fn(async () => ({ found: true, value }))));

      expect(await client.getListPreferences("org-1")).toEqual({ version: 1, by_project: { foldedProjectIds: [] } });
    },
  );

  it("persists list preferences with the org id", async () => {
    const invoke = vi.fn(async (_method: string, params?: unknown) => ({
      found: true,
      value: (params as { value: unknown }).value,
    }));
    const client = new DaemonProjectClient(asRequest(invoke));

    const result = await client.setListPreferences("org-1", {
      version: 1,
      by_project: { foldedProjectIds: ["project-1"] },
    });

    expect(invoke).toHaveBeenCalledWith("preferences.set", {
      scope: "org-1",
      key: "project.navigator",
      value: { version: 1, by_project: { foldedProjectIds: ["project-1"] } },
    });
    expect(result.by_project.foldedProjectIds).toEqual(["project-1"]);
  });

  it("stores project and workspace order through the reorder RPCs", async () => {
    const invoke = vi.fn(async () => ({ ok: true }));
    const client = new DaemonProjectClient(asRequest(invoke));

    await client.reorder("org-1", ["project-2", "project-1"]);
    await client.reorderWorkspaces(["workspace-2", "workspace-1"]);

    expect(invoke).toHaveBeenCalledWith("project.reorder", {
      organizationId: "org-1",
      projectIds: ["project-2", "project-1"],
    });
    expect(invoke).toHaveBeenCalledWith("project.reorderWorkspaces", { workspaceIds: ["workspace-2", "workspace-1"] });
  });
});
