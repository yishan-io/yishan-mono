import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ call: vi.fn(), selectTab: vi.fn(), forgetTab: vi.fn() }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));
vi.mock("@/ids/generateId", () => ({ generateId: () => "id-1" }));
vi.mock("@/queryClient", () => ({ queryClient: { invalidateQueries: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@/workspaces/workspaceActions", () => ({ selectTab: mocked.selectTab, forgetTab: mocked.forgetTab }));

const { closeTab, openNewTab } = await import("./tabActions");
const workspace = { id: "ws-1", localPath: "/code/app" } as WorkspaceRecord;

beforeEach(() => {
  mocked.call.mockReset().mockResolvedValue({ sessionId: "term-1" });
  mocked.selectTab.mockReset();
  mocked.forgetTab.mockReset();
});

describe("openNewTab", () => {
  it("starts a ys chat in the workspace's folder and shows it", async () => {
    await openNewTab("node", workspace, "ys");
    expect(mocked.call).toHaveBeenCalledWith(
      "agentSession.start",
      expect.objectContaining({ sessionId: "id-1", tabId: "id-1", workspaceId: "ws-1", cwd: "/code/app" }),
    );
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "ys:id-1");
  });

  it("starts the user's shell for a terminal, naming no command", async () => {
    await openNewTab("node", workspace, "terminal");
    expect(mocked.call).toHaveBeenCalledTimes(1);
    expect(mocked.call).toHaveBeenCalledWith("terminal.start", {
      workspaceId: "ws-1",
      command: "",
      tabId: "id-1",
      paneId: "pane-id-1",
    });
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "terminal:term-1");
  });

  it("opens a Claude tab as a Claude Code chat by default", async () => {
    mocked.call.mockImplementation(async (method: string) =>
      method === "preferences.get" ? { found: false } : { sessionId: "term-1" },
    );
    await openNewTab("node", workspace, "claude");
    expect(mocked.call).toHaveBeenCalledWith("preferences.get", { scope: "user", key: "claude.settings" });
    expect(mocked.call).toHaveBeenCalledWith(
      "agentSession.start",
      expect.objectContaining({ sessionId: "id-1", workspaceId: "ws-1", agent: "claude" }),
    );
    expect(mocked.call).not.toHaveBeenCalledWith("terminal.start", expect.anything());
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "ys:id-1");
  });

  it("runs Claude Code in a new shell when the desktop's setting says terminal", async () => {
    mocked.call.mockImplementation(async (method: string) =>
      method === "preferences.get" ? { found: true, value: { openIn: "terminal" } } : { sessionId: "term-1" },
    );
    await openNewTab("node", workspace, "claude");
    expect(mocked.call).toHaveBeenCalledWith(
      "terminal.start",
      expect.objectContaining({ command: "", agentKind: "claude" }),
    );
    expect(mocked.call).toHaveBeenCalledWith("terminal.send", { sessionId: "term-1", input: "exec claude\r" });
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "terminal:term-1");
  });
});

describe("closeTab", () => {
  const tab = (kind: "ys" | "terminal" | "claude", sessionId: string, surface: "chat" | "terminal" = "terminal") => ({
    key: `${surface === "chat" ? "ys" : "terminal"}:${sessionId}`,
    kind,
    surface,
    sessionId,
    workspaceId: "ws-1",
    title: "",
    status: "idle" as const,
  });

  it("stops a chat's session and forgets its tab", async () => {
    await closeTab("node", tab("ys", "chat-1", "chat"));
    expect(mocked.call).toHaveBeenCalledWith("agentSession.stop", { sessionId: "chat-1" });
    expect(mocked.forgetTab).toHaveBeenCalledWith("node", "ws-1", "ys:chat-1");
  });

  it("stops a Claude Code chat's agent session", async () => {
    await closeTab("node", tab("claude", "claude-1", "chat"));
    expect(mocked.call).toHaveBeenCalledWith("agentSession.stop", { sessionId: "claude-1" });
    expect(mocked.forgetTab).toHaveBeenCalledWith("node", "ws-1", "ys:claude-1");
  });

  it("stops a terminal's or Claude tab's session", async () => {
    await closeTab("node", tab("claude", "term-1"));
    expect(mocked.call).toHaveBeenCalledWith("terminal.stop", { sessionId: "term-1" });
    expect(mocked.forgetTab).toHaveBeenCalledWith("node", "ws-1", "terminal:term-1");
  });

  it("keeps the tab when the computer could not stop it", async () => {
    mocked.call.mockRejectedValue(new Error("offline"));
    await expect(closeTab("node", tab("terminal", "term-2"))).rejects.toThrow("offline");
    expect(mocked.forgetTab).not.toHaveBeenCalled();
  });
});
