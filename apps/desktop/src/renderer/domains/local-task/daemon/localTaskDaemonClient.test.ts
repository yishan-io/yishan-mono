import type { DaemonRequest } from "@renderer/rpc";
import { describe, expect, it, vi } from "vitest";
import { DaemonLocalTaskClient } from "./localTaskDaemonClient";

/** Test doubles answer whatever the daemon would; the client trusts the shape. */
const asRequest = (invoke: unknown) => invoke as DaemonRequest;

const taskPayload = {
  id: "task-1",
  key: "TASK-1",
  projectId: "project-1",
  title: "Ship desktop",
  description: "Add the Local Task client",
  status: "progressing",
  priority: "high",
  createdAt: "2026-08-24T01:00:00Z",
  updatedAt: "2026-08-24T01:10:00Z",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [{ id: "tag-desktop", name: "Desktop" }],
};

const linkPayload = {
  id: "link-1",
  localTaskId: "task-1",
  workspaceId: "workspace-1",
  status: "progressing",
  linkedAt: "2026-08-24T01:15:00Z",
  unlinkedAt: null,
};

describe("DaemonLocalTaskClient", () => {
  it("uses the complete Local Task RPC method and parameter contract", async () => {
    const invoke = vi.fn(async (method: string) => {
      if (
        method === "localTask.list" ||
        method === "localTask.listWorkspaceLinks" ||
        method === "localTask.listTaskLinks"
      ) {
        return method === "localTask.list" ? [taskPayload] : [linkPayload];
      }
      if (method === "localTask.search") return [{ ...taskPayload, rank: -0.5 }];
      if (method === "localTask.listProjection") {
        return {
          tasks: [taskPayload],
          projectsById: { "project-1": { id: "project-1", name: "Project One", icon: "rocket", color: "#3B82F6" } },
          total: 1,
        };
      }
      if (method === "localTask.listTags") return ["desktop", "cli"];
      if (method === "localTask.listTagCatalog" || method === "localTask.updateTagColor")
        return method === "localTask.listTagCatalog"
          ? [
              {
                id: "tag-desktop",
                key: "desktop",
                name: "Desktop",
                aliases: ["Desktop"],
                color: "#3B82F6",
              },
            ]
          : {
              id: "tag-desktop",
              key: "desktop",
              name: "Desktop",
              aliases: ["Desktop"],
              color: "#3B82F6",
            };
      if (method === "localTask.renameTag") {
        return {
          tag: {
            id: "tag-desktop",
            key: "desktop",
            name: "Desktop",
            aliases: ["Desktop"],
            color: "#3B82F6",
          },
          removedTagId: "tag-merged",
        };
      }
      if (method === "localTask.deleteTag") return { deletedTagId: "tag-desktop" };
      if (method === "localTask.getDetails") {
        return {
          task: taskPayload,
          project: { id: "project-1", name: "Project One", icon: "rocket", color: "#3B82F6" },
          workspaces: [
            { id: "workspace-1", projectId: "project-1", name: "Workspace One", kind: "local", status: "active" },
          ],
        };
      }
      if (method === "localTask.getContextDetails") {
        return {
          directory: "/context/task-1",
          files: [
            { name: "plan.md", path: "/context/task-1/plan.md" },
            { name: "notes.md", path: "/context/task-1/notes.md" },
            { name: "outcome.md", path: "/context/task-1/outcome.md" },
          ],
        };
      }
      if (method === "localTask.unlinkWorkspace") return null;
      if (method.includes("Workspace")) return linkPayload;
      return taskPayload;
    });
    const client = new DaemonLocalTaskClient(asRequest(invoke));

    await client.create({
      id: "d1f47ed0-8035-452e-9419-6bff5ea1c635",
      projectId: "project-1",
      organizationId: "org-1",
      title: "Ship desktop",
      priority: "high",
      tagIds: ["tag-desktop"],
    });
    await client.get("task-1");
    await client.getDetails("task-1");
    await client.list({
      projectId: "project-1",
      status: ["progressing", "new"],
      priority: "high",
      workspaceId: "workspace-1",
      tags: ["desktop", "cli"],
      tagIds: ["tag-desktop", "tag-cli"],
    });
    await client.search("desktop", { status: ["progressing", "new"], tags: ["desktop"], tagIds: ["tag-desktop"] });
    await client.listProjection({ status: ["progressing", "new"] }, "desktop");
    await client.listTags();
    await client.listTagCatalog();
    await client.updateTagColor("tag-desktop", "#3B82F6");
    await client.update("task-1", { status: "done", tagIds: [] });
    await client.renameTag("tag-merged", "Desktop");
    await client.deleteTag("tag-desktop");
    await client.getContext("task-1");
    await client.linkWorkspace("task-1", "workspace-1");
    await client.unlinkWorkspace("link-1");
    await client.updateLinkStatus("link-1", "new");
    await client.listWorkspaceLinks("workspace-1");
    await client.listTaskLinks("task-1");

    expect(invoke.mock.calls).toEqual([
      [
        "localTask.create",
        {
          id: "d1f47ed0-8035-452e-9419-6bff5ea1c635",
          projectId: "project-1",
          organizationId: "org-1",
          title: "Ship desktop",
          priority: "high",
          tagRefs: [{ id: "tag-desktop" }],
        },
      ],
      ["localTask.get", { id: "task-1" }],
      ["localTask.getDetails", { id: "task-1" }],
      [
        "localTask.list",
        {
          projectId: "project-1",
          status: ["progressing", "new"],
          priority: "high",
          workspaceId: "workspace-1",
          tags: ["desktop", "cli"],
          tagIds: ["tag-desktop", "tag-cli"],
        },
      ],
      [
        "localTask.search",
        { query: "desktop", status: ["progressing", "new"], tags: ["desktop"], tagIds: ["tag-desktop"] },
      ],
      ["localTask.listProjection", { query: "desktop", status: ["progressing", "new"] }],
      ["localTask.listTags", {}],
      ["localTask.listTagCatalog", {}],
      ["localTask.updateTagColor", { id: "tag-desktop", color: "#3B82F6" }],
      ["localTask.update", { id: "task-1", status: "done", tagRefs: [] }],
      ["localTask.renameTag", { id: "tag-merged", name: "Desktop" }],
      ["localTask.deleteTag", { id: "tag-desktop" }],
      ["localTask.getContextDetails", { id: "task-1" }],
      ["localTask.linkWorkspace", { taskId: "task-1", workspaceId: "workspace-1" }],
      ["localTask.unlinkWorkspace", { linkId: "link-1" }],
      ["localTask.updateWorkspaceLinkStatus", { linkId: "link-1", status: "new" }],
      ["localTask.listWorkspaceLinks", { workspaceId: "workspace-1" }],
      ["localTask.listTaskLinks", { id: "task-1" }],
    ]);
  });

  it("gets and sets daemon-backed templates", async () => {
    const templatesResult = {
      templates: [
        { id: "default", name: "Standard task", content: "## Goal" },
        { id: "bug", name: "Bug", content: "## Reproduction" },
      ],
      agentDefaultId: "bug",
    };
    const invoke = vi.fn(async () => templatesResult);
    const client = new DaemonLocalTaskClient(asRequest(invoke));

    await expect(client.getTemplates()).resolves.toEqual(templatesResult);
    await expect(client.setTemplates(templatesResult)).resolves.toEqual(templatesResult);
    expect(invoke.mock.calls).toEqual([
      ["localTask.getTemplates", {}],
      ["localTask.setTemplates", templatesResult],
    ]);
  });

  it("preserves removedTagId from a tag merge", async () => {
    const client = new DaemonLocalTaskClient(
      asRequest(
        vi.fn(async () => ({
          tag: { id: "tag-target", key: "target", name: "Target", aliases: ["Target"], color: null },
          removedTagId: "tag-source",
        })),
      ),
    );

    await expect(client.renameTag("tag-source", "Target")).resolves.toEqual({
      tag: { id: "tag-target", key: "target", name: "Target", aliases: ["Target"], color: null },
      removedTagId: "tag-source",
    });
  });

  it("sends explicit empty parameters when listing tag suggestions", async () => {
    const invoke = vi.fn(async () => ["desktop"]);
    const client = new DaemonLocalTaskClient(asRequest(invoke));

    await expect(client.listTags()).resolves.toEqual(["desktop"]);
    expect(invoke.mock.calls).toEqual([["localTask.listTags", {}]]);
  });
});

describe("stable tag ID mutations", () => {
  it("does not fall back to creating a tag when a stale color ID is rejected", async () => {
    const invoke = vi.fn(async (method: string) => {
      if (method === "localTask.updateTagColor") throw new Error("tag not found");
      return taskPayload;
    });
    const client = new DaemonLocalTaskClient(asRequest(invoke));

    await expect(client.updateTagColor("stale-tag-id", "#3B82F6")).rejects.toThrow("tag not found");
    expect(invoke.mock.calls).toEqual([["localTask.updateTagColor", { id: "stale-tag-id", color: "#3B82F6" }]]);
  });
});
