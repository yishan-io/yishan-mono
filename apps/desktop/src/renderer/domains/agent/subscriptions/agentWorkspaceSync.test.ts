// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../state/agentSessionStore";
import { chatStore } from "../state/chatStore";
import { startAgentWorkspaceSync } from "./agentWorkspaceSync";

const runtime = vi.hoisted(() => ({
  releasePiSession: vi.fn(),
  stopPiSession: vi.fn(async () => {}),
  clearPiSessionHandle: vi.fn(),
}));

vi.mock("../runtime/agentSessionRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/agentSessionRuntime")>()),
  ...runtime,
}));

const initialSessionState = agentSessionStore.getState();
const initialAuthState = sessionStore.getState();
const initialChatState = chatStore.getState();

function workspace(id: string): WorkspaceRecord {
  return buildWorkspace({ id, name: id, projectId: `repo-${id}`, sourceBranch: "main", branch: "main" });
}

function addChat(id: string, workspaceId: string, view: "full" | "subagent" = "full") {
  agentSessionStore.getState().add({ id, workspaceId, cwd: "/tmp", title: id, view, status: "live" });
}

const sessionIds = () => Object.keys(agentSessionStore.getState().sessions).sort();

describe("agentWorkspaceSync", () => {
  let stop: () => void;

  beforeEach(() => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    addChat("c1", "w1");
    addChat("child-1", "w1", "subagent");
    addChat("c2", "w2");
    stop = startAgentWorkspaceSync();
    // The first list seen is the baseline.
    seedWorkspaces([workspace("w1"), workspace("w2")]);
  });

  afterEach(() => {
    stop();
    agentSessionStore.setState(initialSessionState, true);
    sessionStore.setState(initialAuthState, true);
    chatStore.setState(initialChatState, true);
    seedWorkspaces([]);
    vi.clearAllMocks();
  });

  it("releases the chats of a workspace that leaves the list within the same scope, without stopping Pi", () => {
    seedWorkspaces([workspace("w2")]);

    expect(sessionIds()).toEqual(["c2"]);
    expect(runtime.releasePiSession).toHaveBeenCalledTimes(2);
    expect(runtime.releasePiSession).toHaveBeenCalledWith("c1");
    expect(runtime.releasePiSession).toHaveBeenCalledWith("child-1");
    expect(runtime.stopPiSession).not.toHaveBeenCalled();
  });

  it("drops the task counts of a workspace that leaves the list", () => {
    chatStore.setState({
      workspaceAgentStatusByWorkspaceId: { w1: "running", w2: "idle" },
      workspaceUnreadToneByWorkspaceId: { w1: "success", w2: "error" },
    });
    seedWorkspaces([workspace("w2")]);

    expect(chatStore.getState().workspaceAgentStatusByWorkspaceId).toEqual({ w2: "idle" });
    expect(chatStore.getState().workspaceUnreadToneByWorkspaceId).toEqual({ w2: "error" });
  });

  it("keeps chats when the list only grows", () => {
    seedWorkspaces([workspace("w1"), workspace("w2"), workspace("w3")]);

    expect(sessionIds()).toEqual(["c1", "c2", "child-1"]);
  });

  it("keeps chats when another scope (an organization switch) shows a different list", () => {
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    seedWorkspaces([workspace("w9")]);

    expect(sessionIds()).toEqual(["c1", "c2", "child-1"]);
    expect(runtime.releasePiSession).not.toHaveBeenCalled();
  });

  it("stops following the list after teardown", () => {
    stop();
    seedWorkspaces([workspace("w1")]);

    expect(sessionIds()).toEqual(["c1", "c2", "child-1"]);
  });
});
