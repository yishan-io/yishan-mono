// @vitest-environment jsdom

import { workspacePreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { apiMocks, setupProjectDaemonTests } from "../../queries/projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getProjects } from "../../queries/projectLookups";
import { seedProjects } from "../../queries/workspaceData.testUtils";
import { getWorkspace } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";
import { subscribeWorkspaceViewInvalidation } from "../../viewInvalidation";
import { createProject } from "./createProject";

const primary = {
  id: "workspace-1",
  organizationId: "org-1",
  projectId: "project-1",
  nodeId: "node-1",
  kind: "primary",
  status: "active",
  state: "active",
  name: "local",
  localPath: "/tmp/repo-1",
};

const project = { id: "project-1", name: "Repo 1", organizationId: "org-1", workspaces: [primary] };

describe("createProject", () => {
  setupProjectDaemonTests();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a local project with one daemon call, lists it last and selects it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    seedProjects([{ id: "existing", name: "Existing" }]);
    const invalidated = vi.fn();
    const unsubscribe = subscribeWorkspaceViewInvalidation(invalidated);
    apiMocks.createProject.mockResolvedValueOnce({ project });

    await createProject({ name: " Repo 1 ", taskPrefix: "TEST", path: " /tmp/repo-1 ", gitUrl: "" });
    unsubscribe();

    expect(apiMocks.createProject).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org-1",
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
    expect(invalidated).toHaveBeenCalledWith(["/tmp/repo-1"]);
    expect(workspaceStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });

  it("creates a project without a checkout from a repository URL", async () => {
    apiMocks.createProject.mockResolvedValueOnce({ project: { ...project, workspaces: [] } });

    await createProject({ name: "Repo 1", taskPrefix: "TEST", gitUrl: "https://github.com/test/repo.git" });

    expect(apiMocks.createProject).toHaveBeenCalledWith(
      expect.objectContaining({ localPath: undefined, repoUrl: "https://github.com/test/repo.git" }),
    );
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "project-1", activeWorkspaceId: "" });
  });

  it("lists and selects the local folder of a path without git", async () => {
    const folder = { ...primary, id: "folder-1", projectId: "", kind: "folder", localPath: "/tmp/notes" };
    apiMocks.createProject.mockResolvedValueOnce({ folder });

    await createProject({ name: "Notes", taskPrefix: "TEST", path: "/tmp/notes" });

    expect(getProjects()).toEqual([]);
    expect(getWorkspace("folder-1")).toMatchObject({ kind: "folder", localPath: "/tmp/notes" });
    expect(workspaceStore.getState()).toMatchObject({
      activeProjectId: LOCAL_FOLDER_PROJECT_ID,
      activeWorkspaceId: "folder-1",
    });
    expect(workspaceStore.getState().activation.id).toBe("folder-1");
  });

  it("uses the default context setting", async () => {
    seedPreference(workspacePreference, { isDefaultContextEnabled: false });
    apiMocks.createProject.mockResolvedValueOnce({ project });

    await createProject({ name: "Repo 1", taskPrefix: "TEST", path: "/tmp/repo-1" });

    expect(apiMocks.createProject).toHaveBeenCalledWith(expect.objectContaining({ contextEnabled: false }));
  });

  it("leaves the list alone when the daemon refuses", async () => {
    apiMocks.createProject.mockRejectedValueOnce(new Error("path is used"));

    await expect(createProject({ name: "Repo", taskPrefix: "TEST", path: "/tmp/repo" })).rejects.toThrow(
      "path is used",
    );

    expect(getProjects()).toEqual([]);
  });

  it("rejects without an organization", async () => {
    sessionStore.setState({ selectedOrganizationId: undefined });

    await expect(
      createProject({ name: "Remote", taskPrefix: "REM", gitUrl: "https://example.com/repo.git" }),
    ).rejects.toThrow();
    expect(apiMocks.createProject).not.toHaveBeenCalled();
  });
});
