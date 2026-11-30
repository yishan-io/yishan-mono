// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PiActiveSessionSummary } from "../daemon/daemonAgentTypes";
import { agentSessionStore } from "../state/agentSessionStore";
import { restoreAgentChatSessionsFromDaemon } from "./agentChatRestore";

const initialSessionState = agentSessionStore.getState();
const sessions = () => agentSessionStore.getState().sessions;

function seed(...ids: string[]) {
  seedWorkspaces(
    ids.map((id) => ({
      id,
      name: id,
      title: id,
      repoId: `repo-${id}`,
      sourceBranch: "main",
      branch: "main",
      summaryId: `summary-${id}`,
      worktreePath: `/work/${id}`,
    })),
  );
}

function summary(overrides: Partial<PiActiveSessionSummary> = {}): PiActiveSessionSummary {
  return { sessionId: "pi-1", tabId: "pi-1", workspaceId: "workspace-1", cwd: "/work/workspace-1", ...overrides };
}

describe("restoreAgentChatSessionsFromDaemon", () => {
  beforeEach(() => {
    agentSessionStore.setState(initialSessionState, true);
    seed("workspace-1", "workspace-2");
  });

  afterEach(() => {
    agentSessionStore.setState(initialSessionState, true);
    seedWorkspaces([]);
  });

  it("restores live daemon sessions under their session id with the daemon's title, without revealing them", async () => {
    await restoreAgentChatSessionsFromDaemon(async () => [summary({ title: "Fix the build" })]);

    expect(sessions()).toEqual({
      "pi-1": {
        id: "pi-1",
        workspaceId: "workspace-1",
        cwd: "/work/workspace-1",
        title: "Fix the build",
        view: "full",
        status: "live",
      },
    });
    expect(sessions()["pi-1"]?.reveal).toBeFalsy();
    // A restored chat resumes: it is not a fresh chat.
    expect(sessions()["pi-1"]?.fresh).toBeUndefined();
  });

  it("defaults the title and falls back to the workspace directory for the cwd", async () => {
    await restoreAgentChatSessionsFromDaemon(async () => [summary({ title: " ", cwd: "" })]);

    expect(sessions()["pi-1"]).toMatchObject({ title: "Agent Chat", cwd: "/work/workspace-1" });
  });

  it("skips sessions already shown and sessions of unknown workspaces", async () => {
    agentSessionStore.getState().add({
      id: "pi-1",
      workspaceId: "workspace-1",
      cwd: "/work/workspace-1",
      title: "Mine",
      view: "full",
      status: "live",
    });

    await restoreAgentChatSessionsFromDaemon(async () => [
      summary({ title: "Daemon" }),
      summary({ sessionId: "pi-2", tabId: "pi-2", workspaceId: "gone" }),
      summary({ sessionId: "pi-3", tabId: "pi-3", workspaceId: "workspace-2", cwd: "/work/workspace-2" }),
    ]);

    expect(Object.keys(sessions()).sort()).toEqual(["pi-1", "pi-3"]);
    expect(sessions()["pi-1"]?.title).toBe("Mine");
  });

  it("restores nothing before workspaces are loaded or when the daemon listing fails", async () => {
    seedWorkspaces([]);
    await restoreAgentChatSessionsFromDaemon(async () => [summary()]);
    expect(sessions()).toEqual({});

    seed("workspace-1");
    await restoreAgentChatSessionsFromDaemon(async () => {
      throw new Error("daemon unavailable");
    });
    expect(sessions()).toEqual({});
  });
});
