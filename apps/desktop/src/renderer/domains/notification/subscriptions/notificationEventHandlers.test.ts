// @vitest-environment jsdom

import { agentSessionStore, resetAgentStatuses } from "@renderer/domains/agent";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { workspaceStore } from "@renderer/domains/workspace";
import {
  buildWorkspace,
  seedProjects,
  seedWorkspaces,
} from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { i18n, initI18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { DaemonEventPayload } from "@yishan-io/core/daemon";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { notificationPreference } from "../queries/notificationPreference";
import { startNotificationEventHandlers } from "./notificationEventHandlers";

type Settings = ReturnType<typeof notificationPreference.parse>;
type Event = DaemonEventPayload<"agent.run.changed">;

const mocks = vi.hoisted(() => ({
  show: vi.fn(async () => ({ sent: true })),
  playSound: vi.fn(async () => ({ played: true })),
}));
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({ notifications: { show: mocks.show, playSound: mocks.playSound } }),
}));

const initialWorkspaceState = workspaceStore.getState();
const initialAgentSessions = agentSessionStore.getState();
const markUnread = vi.fn();
const setAgentStatuses = vi.fn();
let bus = createDaemonEventTestBus();
let stop = () => {};
let nextSession = 0;

function emit(event: Partial<Event>) {
  nextSession += 1;
  bus.emit("agent.run.changed", {
    agent: "claude",
    workspaceId: "workspace-1",
    sessionId: `tab-${nextSession}`,
    state: "finished",
    occurredAt: "2026-04-03T10:00:00.000Z",
    ...event,
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const preferences = (patch: Partial<Settings>) =>
  seedPreference(notificationPreference, {
    volume: 0.4,
    enabledEventTypes: ["run-finished", "pending-question"],
    eventSounds: {
      "run-finished": "zip",
      "run-failed": "alert",
      "pending-question": "ping",
      "pull-request": "pop",
      automation: "chime",
    },
    ...patch,
  });

beforeAll(async () => {
  initI18n();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  preferences({});
  workspaceStore.setState({ markUnread, setAgentStatuses });
  bus = createDaemonEventTestBus();
  stop = startNotificationEventHandlers(bus.subscribe);
});

afterEach(() => {
  stop();
  resetAgentStatuses();
  workspaceStore.setState(initialWorkspaceState, true);
  agentSessionStore.setState(initialAgentSessions, true);
  rendererQueryClient.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("startNotificationEventHandlers", () => {
  it("shows the OS notification and plays the event's sound", async () => {
    emit({ state: "waiting" });
    await settle();

    expect(mocks.show).toHaveBeenCalledExactlyOnceWith({
      title: "Input required",
      body: "Claude Code in workspace-1 is waiting for your input.",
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

  it("only records the agent status of a started run", async () => {
    emit({ state: "started", sessionId: "tab-a" });
    await settle();

    expect(setAgentStatuses).toHaveBeenCalledWith({ "workspace-1": "running" });
    expect(markUnread).not.toHaveBeenCalled();
    expect(mocks.show).not.toHaveBeenCalled();
    emit({ sessionId: "tab-a" });
    expect(setAgentStatuses).toHaveBeenLastCalledWith({});
    await settle();
  });

  it("marks nothing unread without a workspace", () => {
    emit({ workspaceId: "" });
    expect(markUnread).not.toHaveBeenCalled();
  });

  it("handles a repeated event once", async () => {
    emit({ sessionId: "same" });
    emit({ sessionId: "same" });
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
      expect.objectContaining({ title: "Run finished", body: "Claude Code in Orders / Payments has finished." }),
    );
  });

  it.each([
    ["stays quiet about a session in view of a focused window", true, "tab-1", 0],
    ["notifies about a session in view when the window lost focus", false, "tab-1", 1],
    ["notifies when another session is in view", true, "tab-2", 1],
  ])("%s", async (_name, hasFocus, viewedTabId, shown) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(hasFocus);
    agentSessionStore.getState().setViewed(viewedTabId, true);
    emit({ sessionId: "tab-1" });
    await settle();

    expect(mocks.show).toHaveBeenCalledTimes(shown);
    expect(mocks.playSound).toHaveBeenCalledTimes(shown);
    expect(markUnread).toHaveBeenCalledOnce();
  });

  it("shows an automation's notification with its own title and body", async () => {
    preferences({ enabledEventTypes: ["automation"] });
    const notification = { automationId: "a1", automationName: "Nightly", runId: "r1", title: "Done", body: "" };
    bus.emit("automation.notification", notification);
    bus.emit("automation.notification", notification);
    await settle();

    expect(mocks.show).toHaveBeenCalledExactlyOnceWith({ title: "Done", body: undefined, silent: true });
    expect(mocks.playSound).toHaveBeenCalledExactlyOnceWith({ soundId: "chime", volume: 0.4 });
  });

  it("stops listening after teardown", () => {
    stop();
    emit({});
    expect(markUnread).not.toHaveBeenCalled();
  });
});
