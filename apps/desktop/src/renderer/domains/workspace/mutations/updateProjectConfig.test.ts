// @vitest-environment jsdom

import { apiMocks, setupProjectDaemonTests } from "../queries/projectDaemon.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { sessionStore } from "@renderer/domains/session";
import { beforeEach, describe, expect, it } from "vitest";
import { getProject, projectPrimaryWorkspace } from "../queries/projectLookups";
import { seedProjects } from "../queries/workspaceData.testUtils";
import { updateProjectConfig } from "./projectMutations";

const saved = {
  id: "repo-1",
  name: "Saved",
  contextEnabled: true,
  workspaces: [{ id: "primary", projectId: "repo-1", kind: "primary", localPath: "/new", state: "active" }],
};

describe("updateProjectConfig", () => {
  setupProjectDaemonTests();

  beforeEach(() => {
    sessionStore.setState({ daemonId: "daemon-1" });
    seedProjects([
      { id: "repo-1", name: "Old" },
      { id: "repo-2", name: "Other" },
    ]);
  });

  it("saves config and path with one daemon call and shows what the daemon stored", async () => {
    apiMocks.updateProject.mockResolvedValueOnce(saved);

    await updateProjectConfig("repo-1", { name: "Saved", localPath: "/new/subdir", contextEnabled: true });

    expect(apiMocks.updateProject).toHaveBeenCalledExactlyOnceWith({
      projectId: "repo-1",
      name: "Saved",
      localPath: "/new/subdir",
      contextEnabled: true,
    });
    const project = getProject("repo-1");
    expect(project).toMatchObject({ name: "Saved", contextEnabled: true });
    expect(projectPrimaryWorkspace(project ?? { workspaces: [] })?.localPath).toBe("/new");
    expect(getProject("repo-2")?.name).toBe("Other");
  });

  it("keeps the old config when the daemon refuses", async () => {
    apiMocks.updateProject.mockRejectedValueOnce(new Error("path is used"));

    await expect(updateProjectConfig("repo-1", { localPath: "/used" })).rejects.toThrow("path is used");

    expect(getProject("repo-1")?.name).toBe("Old");
  });

  it("ignores a save that ends after the daemon changed, even when it changed back", async () => {
    let finish!: (value: typeof saved) => void;
    apiMocks.updateProject.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const original = sessionStore.getState().daemonId;

    const saving = updateProjectConfig("repo-1", { name: "Saved" });
    sessionStore.setState({ daemonId: "changed" });
    sessionStore.setState({ daemonId: original });
    finish(saved);
    await saving;

    expect(getProject("repo-1")?.name).toBe("Old");
  });
});
