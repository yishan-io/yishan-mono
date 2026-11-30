// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceItem } from "@renderer/domains/workspace/workspaceTypes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { browserSessionStore } from "../state/browserSessionStore";
import { startBrowserWorkspaceSync } from "./browserWorkspaceSync";

const initialSessions = browserSessionStore.getState();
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
  [...new Set(Object.values(browserSessionStore.getState().sessions).map((s) => s.workspaceId))].sort();

describe("browserWorkspaceSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    for (const [workspaceId, url] of [
      ["w1", "https://a.example"],
      ["w1", "https://b.example"],
      ["w2", "https://a.example"],
    ] as const) {
      browserSessionStore.getState().open({ workspaceId, url });
    }
    stop = startBrowserWorkspaceSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    browserSessionStore.setState(initialSessions, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("drops the browser sessions of a workspace that leaves the list within the same scope", () => {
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
