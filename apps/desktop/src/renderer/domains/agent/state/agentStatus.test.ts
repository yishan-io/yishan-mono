import { workspaceStore } from "@renderer/domains/workspace";
import type { AgentRunState, DaemonEventPayload } from "@yishan-io/core/daemon";
import { afterEach, describe, expect, it } from "vitest";
import { clearAgentStatus, recordAgentStatus, resetAgentStatuses } from "./agentStatus";

const initialWorkspaceState = workspaceStore.getState();
const statuses = () => workspaceStore.getState().agentStatusByWorkspaceId;

function record(state: AgentRunState, sessionId = "tab-1") {
  const event: DaemonEventPayload<"agent.run.changed"> = {
    agent: "claude",
    workspaceId: "workspace-1",
    sessionId,
    state,
    occurredAt: "2026-06-26T10:00:00.000Z",
  };

  recordAgentStatus(event);
}

afterEach(() => {
  resetAgentStatuses();
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("agentStatus", () => {
  it("follows one session from start to stop, whatever repeats", () => {
    record("started");
    record("started");
    expect(statuses()).toEqual({ "workspace-1": "running" });

    record("waiting");
    expect(statuses()).toEqual({ "workspace-1": "waiting_input" });

    record("finished");
    record("failed");
    expect(statuses()).toEqual({});
  });

  it("clears the status of a session that ended without a stop event", () => {
    record("started", "tab-agent-1");

    clearAgentStatus("tab-agent-1");

    expect(statuses()).toEqual({});
  });
});
