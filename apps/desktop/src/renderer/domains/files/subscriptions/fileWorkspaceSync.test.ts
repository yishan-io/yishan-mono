// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceItem } from "@renderer/domains/workspace/workspaceTypes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileSessionStore } from "../state/fileSessionStore";
import { startFileWorkspaceSync } from "./fileWorkspaceSync";

const initialFiles = fileSessionStore.getState();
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
  [...new Set(Object.values(fileSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("fileWorkspaceSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    fileSessionStore.getState().open({ workspaceId: "w1", path: "a.ts", view: "file", preview: false });
    fileSessionStore.getState().open({ workspaceId: "w1", path: "b.png", view: "media", preview: false });
    fileSessionStore.getState().open({ workspaceId: "w2", path: "a.ts", view: "file", preview: false });
    stop = startFileWorkspaceSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    fileSessionStore.setState(initialFiles, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the file and media sessions of a workspace that leaves the list within the same scope", () => {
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
