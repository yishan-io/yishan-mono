// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { toastStore } from "@renderer/toast/toastStore";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { seedWorkspaces } from "../state/workspaceStore.testUtils";
import { startWorkspaceEventHandlers } from "./workspaceEventHandlers";

type ConnectionListener = (status: "connected" | "connecting" | "disconnected") => void;

const mocks = vi.hoisted(() => ({
  subscribeDaemonEvent: vi.fn(),
  refreshWorkspaceLists: vi.fn(),
  subscribeConnectionStatus: vi.fn(),
  stopConnectionStatus: vi.fn(),
}));

vi.mock("@renderer/transport/daemon/events", () => ({ subscribeDaemonEvent: mocks.subscribeDaemonEvent }));
vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: { call: vi.fn(), subscribeConnectionStatus: mocks.subscribeConnectionStatus },
}));
vi.mock("../queries/workspaceListRefresh", () => ({ refreshWorkspaceLists: mocks.refreshWorkspaceLists }));

const initialSession = sessionStore.getState();
const initialProgress = workspaceCreateProgressStore.getState();

let bus = createDaemonEventTestBus();
let emitConnectionStatus: ConnectionListener = () => {};
let stop = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  bus = createDaemonEventTestBus();
  mocks.subscribeDaemonEvent.mockImplementation(bus.subscribe);
  mocks.refreshWorkspaceLists.mockResolvedValue(undefined);
  mocks.subscribeConnectionStatus.mockImplementation((listener: ConnectionListener) => {
    emitConnectionStatus = listener;
    listener("disconnected");
    return mocks.stopConnectionStatus;
  });
  sessionStore.setState({ selectedOrganizationId: "org-1" });
  stop = startWorkspaceEventHandlers();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.resetAllMocks();
  sessionStore.setState(initialSession, true);
  workspaceCreateProgressStore.setState(initialProgress, true);
  toastStore.setState({ queue: [] });
});

const progressOf = (workspaceId: string) => workspaceCreateProgressStore.getState().progressByWorkspaceId[workspaceId];

function emitSnapshotChanged(overrides: { organizationId?: string; change?: "created" | "closed" } = {}) {
  bus.emit("workspace.snapshot.changed", {
    organizationId: "org-1",
    resource: "workspace",
    change: "created",
    projectId: "project-1",
    workspaceId: "workspace-1",
    ...overrides,
  });
}

describe("daemon reconnect", () => {
  it("refreshes the lists after a lost connection returns, not after the first one", () => {
    emitConnectionStatus("connected");
    expect(mocks.refreshWorkspaceLists).not.toHaveBeenCalled();

    emitConnectionStatus("disconnected");
    emitConnectionStatus("connecting");
    emitConnectionStatus("connected");
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();

    stop();
    expect(mocks.stopConnectionStatus).toHaveBeenCalledOnce();
  });

  it("logs a failed refresh", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.refreshWorkspaceLists.mockRejectedValue(new Error("offline"));
    emitConnectionStatus("connected");
    emitConnectionStatus("disconnected");
    emitConnectionStatus("connected");
    await vi.advanceTimersByTimeAsync(0);

    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("reconnected"), expect.any(Error));
    consoleError.mockRestore();
  });
});

describe("workspace.snapshot.changed", () => {
  it("turns a burst into one refresh, and refreshes again for a later change", () => {
    emitSnapshotChanged();
    emitSnapshotChanged();
    vi.advanceTimersByTime(600);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledTimes(1);

    emitSnapshotChanged();
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledTimes(2);
  });

  it("ignores another organization", () => {
    emitSnapshotChanged({ organizationId: "org-2" });
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).not.toHaveBeenCalled();
  });

  it("refreshes when no organization is selected", () => {
    sessionStore.setState({ selectedOrganizationId: undefined });
    emitSnapshotChanged();
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
  });

  it("refreshes for a closed workspace only while it is still listed", () => {
    emitSnapshotChanged({ change: "closed" });
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).not.toHaveBeenCalled();

    seedWorkspaces([{ id: "workspace-1", projectId: "project-1" }]);
    emitSnapshotChanged({ change: "closed" });
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
  });

  it("drops a pending refresh when stopped", () => {
    emitSnapshotChanged();
    stop();
    vi.advanceTimersByTime(300);
    expect(mocks.refreshWorkspaceLists).not.toHaveBeenCalled();
  });
});

describe("workspace.state.changed", () => {
  it("refreshes the lists at once", () => {
    bus.emit("workspace.state.changed", {} as never);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
  });
});

describe("workspace creation", () => {
  it("tracks progress until completion, then refreshes without changing the rows itself", () => {
    const row = { id: "workspace-1", projectId: "project-1", status: "provisioning" };
    seedWorkspaces([row]);
    bus.emit("workspace.create.started", {
      workspaceId: "workspace-1",
      organizationId: "org-1",
      projectId: "project-1",
      workspaceName: "feature-a",
      sourceBranch: "main",
      branch: "feature-a",
    });
    bus.emit("workspace.create.progress", {
      workspaceId: "workspace-1",
      stepId: "worktree",
      label: "Fetch & create worktree",
      status: "running",
      createdAt: "2026-06-28T01:00:00.000Z",
    });
    expect(progressOf("workspace-1")?.steps[0]).toMatchObject({ id: "worktree", status: "running" });

    bus.emit("workspace.create.completed", { workspaceId: "workspace-1", worktreePath: "/tmp/feature-a" });
    expect(progressOf("workspace-1")).toBeUndefined();
    expect(getWorkspaces()).toEqual([expect.objectContaining({ ...row, localPath: "" })]);
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
  });

  it("refreshes on completion of a workspace that is not listed yet", () => {
    bus.emit("workspace.create.completed", { workspaceId: "workspace-1", worktreePath: "/tmp/feature-a" });
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
    expect(getWorkspaces()).toEqual([]);
  });

  it("shows the setup script warnings that arrive with completion", () => {
    seedWorkspaces([{ id: "workspace-1", projectId: "project-1", name: "Feature A" }]);
    bus.emit("workspace.create.completed", {
      workspaceId: "workspace-1",
      worktreePath: "/tmp/feature-a",
      lifecycleScriptWarnings: [
        {
          scriptKind: "setup",
          timedOut: false,
          message: "pnpm install failed",
          command: "pnpm install",
          stdoutExcerpt: "",
          stderrExcerpt: "ERR",
          exitCode: 1,
          signal: null,
          logFilePath: null,
        },
      ],
    });
    expect(toastStore.getState().queue).toEqual([
      expect.objectContaining({ message: "Feature A: pnpm install failed" }),
    ]);
  });

  it("removes the row and reports the error when creation fails", () => {
    seedWorkspaces([{ id: "workspace-1", projectId: "project-1" }]);
    workspaceCreateProgressStore.getState().startWorkspaceCreateProgress("workspace-1");
    bus.emit("workspace.create.failed", { workspaceId: "workspace-1", message: "branch exists" });

    expect(progressOf("workspace-1")).toBeUndefined();
    expect(getWorkspaces()).toEqual([]);
    expect(toastStore.getState().queue).toEqual([expect.objectContaining({ message: "branch exists" })]);
  });
});

describe("cleanup of a closed workspace", () => {
  it.each([
    [true, 'Workspace "Feature A" is closed, but its files could not be removed. Yishan will try again. locked'],
    [false, 'Workspace "Feature A" is closed, but its branch could not be deleted. locked'],
  ])("reports a failure (will retry: %s)", async (willRetry, message) => {
    const { initI18n, i18n } = await import("@renderer/i18n");
    await initI18n();
    await i18n.changeLanguage("en");
    bus.emit("workspace.cleanup.failed", {
      workspaceId: "workspace-1",
      workspaceName: "Feature A",
      message: "locked",
      willRetry,
    });

    expect(toastStore.getState().queue).toEqual([expect.objectContaining({ severity: "error", message })]);
  });

  it("reports the processes that could not be stopped", async () => {
    const { initI18n, i18n } = await import("@renderer/i18n");
    await initI18n();
    await i18n.changeLanguage("en");
    bus.emit("workspace.cleanup.processesLeft", {
      workspaceId: "workspace-1",
      workspaceName: "Feature A",
      errors: ["pid 1", "pid 2"],
    });

    expect(toastStore.getState().queue).toEqual([
      expect.objectContaining({ message: expect.stringContaining("2 process(es) could not be terminated") }),
    ]);
  });
});
