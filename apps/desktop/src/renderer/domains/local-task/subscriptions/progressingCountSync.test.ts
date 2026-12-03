import { seedProjects } from "@renderer/domains/workspace/queries/projectData.testUtils";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startProgressingCountSync } from "./progressingCountSync";

const refresh = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../commands/localTaskCommands", () => ({ refreshProgressingLocalTaskCount: refresh }));

const workspace = (id: string) =>
  buildWorkspace({
    id,
    projectId: "project-1",
    name: id,
    sourceBranch: "main",
    branch: id,
  });

let stop = () => {};
afterEach(() => {
  stop();
  rendererQueryClient.clear();
  refresh.mockClear();
});

describe("startProgressingCountSync", () => {
  it("refreshes the count when the loaded workspace list changes, and only then", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1")]);
    stop = startProgressingCountSync();

    seedWorkspaces([workspace("workspace-1")]);
    expect(refresh).not.toHaveBeenCalled();

    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    expect(refresh).toHaveBeenCalledOnce();
  });
});
