// @vitest-environment jsdom

import { agentSessionStore } from "@renderer/domains/agent";
import { workspaceStore } from "@renderer/domains/workspace";
import {
  buildWorkspace,
  seedProjects,
  seedWorkspaces,
} from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@shared/notifications/notificationPreferences";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startNotificationEventHandlers } from "./notificationEventHandlers";

type Event = DaemonEventPayload<"notification.event">;

const mocks = vi.hoisted(() => ({
  show: vi.fn(async () => ({ sent: true })),
  playSound: vi.fn(async () => ({ played: true })),
  getPreferences: vi.fn(),
}));
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({ notifications: { show: mocks.show, playSound: mocks.playSound } }),
}));
vi.mock("../queries/notificationPreferences", () => ({ getNotificationPreferences: mocks.getPreferences }));

const initialWorkspaceState = workspaceStore.getState();
const initialAgentSessions = agentSessionStore.getState();
const markUnread = vi.fn();
const setAgentStatuses = vi.fn();
let bus = createDaemonEventTestBus();
let stop = () => {};
let nextId = 0;

function emit(event: Partial<Event>) {
  nextId += 1;
  bus.emit("notification.event", {
    id: `event-${nextId}`,
    title: "Run Completed",
    body: "Workspace workspace-1 has completed successfully.",
    tone: "success",
    createdAt: "2026-04-03T10:00:00.000Z",
    workspaceId: "workspace-1",
    silent: false,
    notificationEventType: "run-finished",
    observerStatus: { sessionKey: "workspace-1:tab-1:pane-1", normalizedEventType: "stop" },
    ...event,
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const preferences = (patch: Partial<typeof DEFAULT_NOTIFICATION_PREFERENCES>) =>
  mocks.getPreferences.mockReturnValue({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    enabled: true,
    osEnabled: true,
    soundEnabled: true,
    volume: 0.4,
    enabledEventTypes: ["run-finished", "pending-question"],
    eventSounds: { "run-finished": "zip", "run-failed": "alert", "pending-question": "ping" },
    ...patch,
  });

beforeEach(() => {
  preferences({});
  workspaceStore.setState({ markUnread, setAgentStatuses });
  bus = createDaemonEventTestBus();
  stop = startNotificationEventHandlers(bus.subscribe);
});

afterEach(() => {
  stop();
  workspaceStore.setState(initialWorkspaceState, true);
  agentSessionStore.setState(initialAgentSessions, true);
  rendererQueryClient.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("startNotificationEventHandlers", () => {
  it("shows the OS notification and plays the event's sound", async () => {
    emit({ notificationEventType: "pending-question", title: "Input Required", tone: "error" });
    await settle();

    expect(mocks.show).toHaveBeenCalledExactlyOnceWith({
      title: "Input Required",
      body: "Workspace workspace-1 has completed successfully.",
      silent: true,
    });
    expect(mocks.playSound).toHaveBeenCalledExactlyOnceWith({ soundId: "ping", volume: 0.4 });
    expect(markUnread).toHaveBeenCalledExactlyOnceWith("workspace-1", "error");
  });

  it.each([
    ["notifications are off", { enabled: false }, 0, 0],
    ["the event type is off", { enabledEventTypes: [] }, 0, 0],
    ["OS notifications are off", { osEnabled: false }, 0, 1],
    ["sounds are off", { soundEnabled: false }, 1, 0],
    ["the volume is zero", { volume: 0 }, 1, 0],
  ])("follows the preferences when %s", async (_name, patch, shown, played) => {
    preferences(patch);
    emit({});
    await settle();

    expect(mocks.show).toHaveBeenCalledTimes(shown);
    expect(mocks.playSound).toHaveBeenCalledTimes(played);
    expect(markUnread).toHaveBeenCalledOnce();
  });

  it("only records the agent status of a silent event", async () => {
    emit({
      silent: true,
      notificationEventType: undefined,
      observerStatus: { sessionKey: "workspace-1:tab-1:pane-1", normalizedEventType: "start" },
    });
    await settle();

    expect(setAgentStatuses).toHaveBeenCalledWith({ "workspace-1": "running" });
    expect(markUnread).not.toHaveBeenCalled();
    expect(mocks.show).not.toHaveBeenCalled();
    emit({});
    expect(setAgentStatuses).toHaveBeenLastCalledWith({});
  });

  it("marks nothing unread without a workspace", () => {
    emit({ workspaceId: undefined });
    expect(markUnread).not.toHaveBeenCalled();
  });

  it("handles a repeated event once", async () => {
    emit({ id: "same" });
    emit({ id: "same" });
    await settle();

    expect(mocks.show).toHaveBeenCalledOnce();
    expect(mocks.playSound).toHaveBeenCalledOnce();
    expect(markUnread).toHaveBeenCalledOnce();
  });

  it("names the workspace instead of its id", async () => {
    seedProjects([{ id: "project-1", name: "Orders" }]);
    seedWorkspaces([buildWorkspace({ id: "workspace-1", projectId: "project-1", name: "Payments" })]);
    emit({});
    await settle();

    expect(mocks.show).toHaveBeenCalledWith(
      expect.objectContaining({ body: "Workspace Orders / Payments has completed successfully." }),
    );
  });

  it.each([
    ["stays quiet about a session in view of a focused window", true, "tab-1", 0],
    ["notifies about a session in view when the window lost focus", false, "tab-1", 1],
    ["notifies when another session is in view", true, "tab-2", 1],
  ])("%s", async (_name, hasFocus, viewedTabId, shown) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(hasFocus);
    agentSessionStore.getState().setViewed(viewedTabId, true);
    emit({});
    await settle();

    expect(mocks.show).toHaveBeenCalledTimes(shown);
    expect(mocks.playSound).toHaveBeenCalledTimes(shown);
    expect(markUnread).toHaveBeenCalledOnce();
  });

  it("stops listening after teardown", () => {
    stop();
    emit({});
    expect(markUnread).not.toHaveBeenCalled();
  });
});
