// @vitest-environment jsdom

import { apiMocks, setupProjectDaemonTests } from "../../queries/projectDaemon.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getProjects } from "../../queries/projectLookups";
import { seedProjects } from "../../queries/workspaceData.testUtils";
import { getWorkspace } from "../../queries/workspaceLookups";
import { workspacePreference } from "../../queries/workspacePreference";
import { workspaceStore } from "../../state/workspaceStore";
import { createAndSelectProject } from "./createAndSelectProject";

const primary = {
  id: "workspace-1",
  projectId: "project-1",
  nodeId: "node-1",
  kind: "primary",
  status: "active",
  state: "active",
  name: "local",
  localPath: "/tmp/repo-1",
};

const project = { id: "project-1", name: "Repo 1", workspaces: [primary] };

describe("createAndSelectProject", () => {
  setupProjectDaemonTests();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a local project with one daemon call, lists it last and selects it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    seedProjects([{ id: "existing", name: "Existing" }]);
    apiMocks.createProject.mockResolvedValueOnce({ project });

    await createAndSelectProject({ name: " Repo 1 ", taskPrefix: "TEST", path: " /tmp/repo-1 ", gitUrl: "" });

    expect(apiMocks.createProject).toHaveBeenCalledExactlyOnceWith({
      name: "Repo 1",
      taskPrefix: "TEST",
      localPath: "/tmp/repo-1",
      repoUrl: undefined,
      contextEnabled: true,
      icon: "folder",
      color: "#1E66F5",
    });
    expect(getProjects().map(({ id }) => id)).toEqual(["existing", "project-1"]);
    expect(getWorkspace("workspace-1")).toMatchObject(primary);
    expect(workspaceStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });

  it("creates a project without a checkout from a repository URL", async () => {
    apiMocks.createProject.mockResolvedValueOnce({ project: { ...project, workspaces: [] } });

    await createAndSelectProject({ name: "Repo 1", taskPrefix: "TEST", gitUrl: "https://github.com/test/repo.git" });

    expect(apiMocks.createProject).toHaveBeenCalledWith(
      expect.objectContaining({ localPath: undefined, repoUrl: "https://github.com/test/repo.git" }),
    );
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "project-1", activeWorkspaceId: "" });
  });

  it("lists and selects a folder project made from a path without git", async () => {
    const folderPrimary = { ...primary, id: "notes-primary", projectId: "notes", localPath: "/tmp/notes" };
    const folderProject = { ...project, id: "notes", sourceType: "folder", workspaces: [folderPrimary] };
    apiMocks.createProject.mockResolvedValueOnce({ project: folderProject });

    await createAndSelectProject({ name: "Notes", taskPrefix: "TEST", path: "/tmp/notes" });

    expect(getProjects().map((item) => item.id)).toEqual(["notes"]);
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "notes", activeWorkspaceId: "notes-primary" });
  });

  it("uses the default context setting", async () => {
    seedPreference(workspacePreference, { isDefaultContextEnabled: false });
    apiMocks.createProject.mockResolvedValueOnce({ project });

    await createAndSelectProject({ name: "Repo 1", taskPrefix: "TEST", path: "/tmp/repo-1" });

    expect(apiMocks.createProject).toHaveBeenCalledWith(expect.objectContaining({ contextEnabled: false }));
  });

  it("leaves the list alone when the daemon refuses", async () => {
    apiMocks.createProject.mockRejectedValueOnce(new Error("path is used"));

    await expect(createAndSelectProject({ name: "Repo", taskPrefix: "TEST", path: "/tmp/repo" })).rejects.toThrow(
      "path is used",
    );

    expect(getProjects()).toEqual([]);
  });
});
