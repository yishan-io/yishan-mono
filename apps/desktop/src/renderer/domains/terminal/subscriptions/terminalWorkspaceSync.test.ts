// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { startTerminalWorkspaceSync } from "./terminalWorkspaceSync";

vi.mock("@renderer/domains/agent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/agent")>()),
  clearAgentStatusForSession: vi.fn(),
}));

const initialSessionState = terminalSessionStore.getState();
const initialAuthState = sessionStore.getState();

function workspace(id: string): WorkspaceRecord {
  return buildWorkspace({
    id,
    name: id,
    projectId: `repo-${id}`,
    sourceBranch: "main",
    branch: "main",
  });
}

const sessionIds = () => Object.keys(terminalSessionStore.getState().sessions).sort();

describe("terminalWorkspaceSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    terminalSessionStore.getState().add({ id: "s1", workspaceId: "w1", title: "One" });
    terminalSessionStore.getState().add({ id: "s2", workspaceId: "w2", title: "Two" });
    stop = startTerminalWorkspaceSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    terminalSessionStore.setState(initialSessionState, true);
    sessionStore.setState(initialAuthState, true);
    seedWorkspaces([]);
  });

  it("ends the sessions of a workspace that leaves the list within the same scope", () => {
    seedWorkspaces([workspace("w1")]);

    expect(sessionIds()).toEqual(["s1"]);
  });

  it("keeps sessions when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(sessionIds()).toEqual(["s1", "s2"]);
  });

  it("keeps sessions when another scope shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(sessionIds()).toEqual(["s1", "s2"]);
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(sessionIds()).toEqual(["s1", "s2"]);
  });
});
