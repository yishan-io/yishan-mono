// @vitest-environment jsdom

import { apiMocks, rpcMocks, setupProjectDaemonTests } from "../queries/projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { describe, expect, it, vi } from "vitest";
import { getProjects } from "../queries/projectLookups";
import { seedProjects } from "../queries/workspaceData.testUtils";
import { promoteGitLocalProject } from "./promoteGitLocalProject";

describe("promoteGitLocalProject", () => {
  setupProjectDaemonTests();

  it("applies the authoritative Git record after promoting a git-local project", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedProjects([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git-local",
        repoKey: "project-1",
      },
    ]);
    const promoted = {
      id: "project-1",
      name: "Project 1",
      sourceType: "git",
      repoProvider: "github",
      repoUrl: "https://github.com/acme/project-1.git",
      repoKey: "acme/project-1",
      icon: "folder",
      color: "#111111",
      setupScript: "",
      postScript: "",
      commands: [],
      contextEnabled: true,
      taskPrefix: "PROJ",
      organizationId: "org-1",
      createdByUserId: "user-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    apiMocks.promoteGitLocalProject.mockResolvedValue(promoted);
    // The daemon list returns the promoted record on the reload that follows.
    rpcMocks.listProjects.mockResolvedValueOnce([{ ...promoted, workspaces: [] }]);

    await promoteGitLocalProject("project-1", "https://github.com/acme/project-1.git");

    expect(apiMocks.promoteGitLocalProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      remoteUrl: "https://github.com/acme/project-1.git",
    });
    expect(getProjects()[0]).toMatchObject({
      sourceType: "git",
      repoProvider: "github",
      repoUrl: "https://github.com/acme/project-1.git",
      repoKey: "acme/project-1",
    });
  });
});
