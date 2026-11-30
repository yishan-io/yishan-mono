// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceItem } from "@renderer/domains/workspace/workspaceTypes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { diffSessionStore } from "../state/diffSessionStore";
import { startDiffWorkspaceSync } from "./diffWorkspaceSync";

const initialDiffs = diffSessionStore.getState();
const initialAuthState = sessionStore.getState();

function workspace(id: string): WorkspaceItem {
  return {
    id,
    name: id,
    title: id,
    repoId: `repo-${id}`,
    sourceBranch: "main",
    branch: "main",
    summaryId: `summary-${id}`,
  };
}

const workspaceIds = () =>
  [...new Set(Object.values(diffSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("diffWorkspaceSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    for (const [workspaceId, path] of [
      ["w1", "a.ts"],
      ["w1", "b.ts"],
      ["w2", "a.ts"],
    ] as const) {
      diffSessionStore.getState().open({
        workspaceId,
        path,
        source: { kind: "workspace" },
        oldContent: "",
        newContent: "",
        preview: false,
      });
    }
    stop = startDiffWorkspaceSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    diffSessionStore.setState(initialDiffs, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the diff sessions of a workspace that leaves the list within the same scope", () => {
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1"]);
    seedWorkspaces([]);
    expect(workspaceIds()).toEqual([]);
  });

  it("keeps sessions when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("keeps sessions when another scope shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(workspaceIds()).toEqual(["w1", "w2"]);
  });
});
