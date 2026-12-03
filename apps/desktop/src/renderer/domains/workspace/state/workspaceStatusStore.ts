import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type WorkspaceAgentStatus = "running" | "waiting_input" | "idle";
export type WorkspaceUnreadTone = "success" | "error";
export type WorkspaceChangeTotals = { additions: number; deletions: number };

type WorkspaceStatusState = {
  agentStatusByWorkspaceId: Record<string, WorkspaceAgentStatus>;
  unreadToneByWorkspaceId: Record<string, WorkspaceUnreadTone>;
  changeTotalsByWorkspaceId: Record<string, WorkspaceChangeTotals>;
  /** Replaces every workspace's agent status; a workspace left out is idle. */
  setAgentStatuses: (statusByWorkspaceId: Record<string, WorkspaceAgentStatus>) => void;
  /** Marks a workspace unread; an unread error stays until it is cleared. */
  markUnread: (workspaceId: string, tone: WorkspaceUnreadTone) => void;
  clearUnread: (workspaceId: string) => void;
  setChangeTotals: (workspaceId: string, totals: WorkspaceChangeTotals) => void;
  /** Drops the status of workspaces that are gone. */
  forgetWorkspaces: (workspaceIds: Iterable<string>) => void;
};

/**
 * What a workspace's row shows about it. The Domains that know write it: Agent
 * the agent status, Notification the unread tone, Git the change totals.
 */
export const workspaceStatusStore = create<WorkspaceStatusState>()(
  immer((set) => ({
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    changeTotalsByWorkspaceId: {},
    setAgentStatuses: (statusByWorkspaceId) => {
      set((state) => {
        state.agentStatusByWorkspaceId = { ...statusByWorkspaceId };
      });
    },
    markUnread: (workspaceId, tone) => {
      set((state) => {
        if (state.unreadToneByWorkspaceId[workspaceId] !== "error") state.unreadToneByWorkspaceId[workspaceId] = tone;
      });
    },
    clearUnread: (workspaceId) => {
      set((state) => {
        delete state.unreadToneByWorkspaceId[workspaceId];
      });
    },
    setChangeTotals: (workspaceId, totals) => {
      set((state) => {
        state.changeTotalsByWorkspaceId[workspaceId] = totals;
      });
    },
    forgetWorkspaces: (workspaceIds) => {
      set((state) => {
        for (const id of workspaceIds) {
          delete state.agentStatusByWorkspaceId[id];
          delete state.unreadToneByWorkspaceId[id];
          delete state.changeTotalsByWorkspaceId[id];
        }
      });
    },
  })),
);
