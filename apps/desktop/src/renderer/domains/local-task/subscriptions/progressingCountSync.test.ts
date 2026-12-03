import { getQueryScope } from "@renderer/domains/session";
import {
  buildWorkspace,
  seedProjects,
  seedWorkspaces,
} from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it } from "vitest";
import { localTaskKeys } from "../queries/localTaskQueries";
import { startProgressingCountSync } from "./progressingCountSync";

const countKey = () => localTaskKeys.progressingCount(getQueryScope());
const isInvalidated = () => rendererQueryClient.getQueryState(countKey())?.isInvalidated;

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
});

describe("startProgressingCountSync", () => {
  it("refreshes the count when the loaded workspace list changes, and only then", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1")]);
    rendererQueryClient.setQueryData(countKey(), 1);
    stop = startProgressingCountSync();

    seedWorkspaces([workspace("workspace-1")]);
    expect(isInvalidated()).toBe(false);

    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    expect(isInvalidated()).toBe(true);
  });
});
