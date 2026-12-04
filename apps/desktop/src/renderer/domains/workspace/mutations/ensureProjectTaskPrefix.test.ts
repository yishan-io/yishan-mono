// @vitest-environment jsdom

import { apiMocks, setupProjectDaemonTests } from "../queries/projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { describe, expect, it } from "vitest";
import { getProjects } from "../queries/projectLookups";
import { seedProjects } from "../queries/workspaceData.testUtils";
import { ensureProjectTaskPrefix } from "./projectMutations";

describe("ensureProjectTaskPrefix", () => {
  setupProjectDaemonTests();

  it("ensures a missing task prefix and applies it to the project store", async () => {
    seedProjects([
      {
        id: "repo-1",
        name: "Repo 1",
        taskPrefix: null,
      },
    ]);
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.ensureProjectTaskPrefix.mockResolvedValueOnce({
      id: "repo-1",
      taskPrefix: "REPO",
    });

    await ensureProjectTaskPrefix("repo-1");

    expect(apiMocks.ensureProjectTaskPrefix).toHaveBeenCalledWith({ organizationId: "org-1", projectId: "repo-1" });
    expect(getProjects()[0]?.taskPrefix).toBe("REPO");
  });
});
