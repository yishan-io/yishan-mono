import { sessionStore } from "@renderer/domains/session";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaceStatusStore } from "../state/workspaceStatusStore";
import { buildWorkspace, seedWorkspaces } from "../state/workspaceStore.testUtils";
import { startWorkspaceStatusCleanup } from "./closedWorkspaces";

const initialStatus = workspaceStatusStore.getState();
const initialSession = sessionStore.getState();
let stop = () => {};

const workspace = (id: string) => buildWorkspace({ id, name: id, projectId: "p", sourceBranch: "main", branch: id });

beforeEach(() => {
  stop = startWorkspaceStatusCleanup();
  seedWorkspaces([workspace("w1"), workspace("w2")]);
  workspaceStatusStore.setState({
    agentStatusByWorkspaceId: { w1: "running", w2: "idle" },
    unreadToneByWorkspaceId: { w1: "success", w2: "error" },
    changeTotalsByWorkspaceId: { w1: { additions: 1, deletions: 2 }, w2: { additions: 3, deletions: 4 } },
  });
});

afterEach(() => {
  stop();
  workspaceStatusStore.setState(initialStatus, true);
  sessionStore.setState(initialSession, true);
  seedWorkspaces([]);
});

describe("startWorkspaceStatusCleanup", () => {
  it("drops the status of a workspace that leaves the list", () => {
    seedWorkspaces([workspace("w2")]);

    expect(workspaceStatusStore.getState()).toMatchObject({
      agentStatusByWorkspaceId: { w2: "idle" },
      unreadToneByWorkspaceId: { w2: "error" },
      changeTotalsByWorkspaceId: { w2: { additions: 3, deletions: 4 } },
    });
    expect(Object.keys(workspaceStatusStore.getState().changeTotalsByWorkspaceId)).toEqual(["w2"]);
  });

  it("keeps it when an organization switch shows another list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(Object.keys(workspaceStatusStore.getState().unreadToneByWorkspaceId)).toEqual(["w1", "w2"]);
  });
});
