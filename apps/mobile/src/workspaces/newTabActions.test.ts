import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ call: vi.fn(), selectTab: vi.fn() }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));
vi.mock("@/ids/generateId", () => ({ generateId: () => "id-1" }));
vi.mock("@/queryClient", () => ({ queryClient: { invalidateQueries: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@/workspaces/workspaceActions", () => ({ selectTab: mocked.selectTab }));

const { openNewTab } = await import("./newTabActions");
const workspace = { id: "ws-1", localPath: "/code/app" } as WorkspaceRecord;

beforeEach(() => {
  mocked.call.mockReset().mockResolvedValue({ sessionId: "term-1" });
  mocked.selectTab.mockReset();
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

  it("runs Claude Code in a new shell for a Claude tab", async () => {
    await openNewTab("node", workspace, "claude");
    expect(mocked.call).toHaveBeenCalledWith(
      "terminal.start",
      expect.objectContaining({ command: "", agentKind: "claude" }),
    );
    expect(mocked.call).toHaveBeenCalledWith("terminal.send", { sessionId: "term-1", input: "exec claude\r" });
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "terminal:term-1");
  });
});
