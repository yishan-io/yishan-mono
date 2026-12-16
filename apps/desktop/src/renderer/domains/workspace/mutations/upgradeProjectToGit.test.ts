// @vitest-environment jsdom

import { apiMocks, rpcMocks, setupProjectDaemonTests } from "../queries/projectDaemon.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { describe, expect, it } from "vitest";
import { getProjects } from "../queries/projectLookups";
import { seedProjects } from "../queries/workspaceData.testUtils";
import { upgradeProjectToGit } from "./projectMutations";

describe("upgradeProjectToGit", () => {
  setupProjectDaemonTests();

  it("upgrades the folder project and loads the upgraded record", async () => {
    seedProjects([{ id: "notes", name: "Notes", sourceType: "folder" }]);
    apiMocks.upgradeProjectToGit.mockResolvedValue({ id: "notes" });
    rpcMocks.listProjects.mockResolvedValueOnce([
      { id: "notes", name: "Notes", sourceType: "git-local", repoKey: "notes", workspaces: [] },
    ]);

    await upgradeProjectToGit("notes");

    expect(apiMocks.upgradeProjectToGit).toHaveBeenCalledWith({ projectId: "notes" });
    expect(getProjects()[0]).toMatchObject({ id: "notes", sourceType: "git-local" });
  });

  it("throws the daemon's refusal", async () => {
    seedProjects([{ id: "notes", name: "Notes", sourceType: "folder" }]);
    apiMocks.upgradeProjectToGit.mockRejectedValue(new Error("/notes is not a Git repository"));

    await expect(upgradeProjectToGit("notes")).rejects.toThrow("/notes is not a Git repository");
  });
});
