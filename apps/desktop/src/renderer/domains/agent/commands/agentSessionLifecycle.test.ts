import { workspaceStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import {
  clearAgentStatusForSession,
  recordAgentObserverStatus,
  resetAgentLifecycleState,
} from "./agentSessionLifecycle";

const initialWorkspaceState = workspaceStore.getState();
const statuses = () => workspaceStore.getState().agentStatusByWorkspaceId;

function record(normalizedEventType: "start" | "wait_input" | "stop", sessionKey = "workspace-1:tab-1:pane-1") {
  const event: DaemonEventPayload<"notification.event"> = {
    id: "event",
    title: "Event",
    tone: "success",
    createdAt: "2026-06-26T10:00:00.000Z",
    workspaceId: "workspace-1",
    observerStatus: { normalizedEventType, sessionKey },
  };

  recordAgentObserverStatus(event, { setAgentStatuses: workspaceStore.getState().setAgentStatuses });
}

afterEach(() => {
  resetAgentLifecycleState();
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("agent session lifecycle", () => {
  it("follows one session from start to stop, whatever repeats", () => {
    record("start");
    record("start");
    expect(statuses()).toEqual({ "workspace-1": "running" });

    record("wait_input");
    expect(statuses()).toEqual({ "workspace-1": "waiting_input" });

    record("stop");
    record("stop");
    expect(statuses()).toEqual({});
  });

  it("clears the status of a session that ended without a stop event", () => {
    record("start", "workspace-1:tab-agent-1:pane-1");

    clearAgentStatusForSession("tab-agent-1");

    expect(statuses()).toEqual({});
  });
});
