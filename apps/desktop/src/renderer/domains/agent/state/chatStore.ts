import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type WorkspaceAgentStatus = "running" | "waiting_input" | "idle";
export type WorkspaceUnreadTone = "success" | "error";

export type ChatStoreState = {
  workspaceAgentStatusByWorkspaceId: Record<string, WorkspaceAgentStatus>;
  workspaceUnreadToneByWorkspaceId: Record<string, WorkspaceUnreadTone>;
  setWorkspaceAgentStatusByWorkspaceId: (statusByWorkspaceId: Record<string, WorkspaceAgentStatus>) => void;
  recordWorkspaceUnreadNotification: (workspaceId: string, tone: WorkspaceUnreadTone) => void;
  markWorkspaceNotificationsRead: (workspaceId: string) => void;
  removeWorkspaceTaskCounts: (workspaceIds: string[]) => void;
};

/** Keeps only entries whose keys are not present in the removal set. */
function omitKeys<T>(record: Record<string, T>, removedIds: Set<string>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([id]) => !removedIds.has(id)));
}

/** Stores per-workspace agent status and unread notification tone. */
export const chatStore = create<ChatStoreState>()(
  immer((set) => {
    return {
      workspaceAgentStatusByWorkspaceId: {},
      workspaceUnreadToneByWorkspaceId: {},
      setWorkspaceAgentStatusByWorkspaceId: (statusByWorkspaceId) => {
        set(() => ({
          workspaceAgentStatusByWorkspaceId: { ...statusByWorkspaceId },
        }));
      },
      recordWorkspaceUnreadNotification: (workspaceId, tone) => {
        const trimmedWorkspaceId = workspaceId.trim();
        if (!trimmedWorkspaceId) {
          return;
        }

        set((state) => {
          const previousTone = state.workspaceUnreadToneByWorkspaceId[trimmedWorkspaceId];
          const nextTone = previousTone === "error" ? "error" : tone;
          if (previousTone === nextTone) {
            return state;
          }

          return {
            workspaceUnreadToneByWorkspaceId: {
              ...state.workspaceUnreadToneByWorkspaceId,
              [trimmedWorkspaceId]: nextTone,
            },
          };
        });
      },
      markWorkspaceNotificationsRead: (workspaceId) => {
        const trimmedWorkspaceId = workspaceId.trim();
        if (!trimmedWorkspaceId) {
          return;
        }

        set((state) => {
          if (!(trimmedWorkspaceId in state.workspaceUnreadToneByWorkspaceId)) {
            return state;
          }

          return {
            workspaceUnreadToneByWorkspaceId: omitKeys(
              state.workspaceUnreadToneByWorkspaceId,
              new Set([trimmedWorkspaceId]),
            ),
          };
        });
      },
      removeWorkspaceTaskCounts: (workspaceIds) => {
        if (workspaceIds.length === 0) {
          return;
        }

        const removedWorkspaceIds = new Set(workspaceIds);
        set((state) => ({
          workspaceAgentStatusByWorkspaceId: omitKeys(state.workspaceAgentStatusByWorkspaceId, removedWorkspaceIds),
          workspaceUnreadToneByWorkspaceId: omitKeys(state.workspaceUnreadToneByWorkspaceId, removedWorkspaceIds),
        }));
      },
    };
  }),
);
