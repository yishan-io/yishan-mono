import type { NotificationTone } from "@renderer/ui/notification/notificationTone";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type WorkspaceAgentStatus = "running" | "waiting_input" | "idle";
export type WorkspaceUnreadTone = "success" | "error";
type WorkspaceChangeTotals = { additions: number; deletions: number };

type CreateProgressEvent = DaemonEventPayload<"workspace.create.progress">;

export type WorkspaceCreateStep = {
  id: string;
  label: string;
  status: CreateProgressEvent["status"];
  message?: string;
};

export type WorkspaceStoreState = {
  activeProjectId: string;
  activeWorkspaceId: string;
  /** The latest explicit activation; `count` grows by one per activation. */
  activation: { count: number; id: string };

  agentStatusByWorkspaceId: Record<string, WorkspaceAgentStatus>;
  unreadToneByWorkspaceId: Record<string, WorkspaceUnreadTone>;
  changeTotalsByWorkspaceId: Record<string, WorkspaceChangeTotals>;
  /** The steps of workspaces created in this session; they mean something only while one is provisioning. */
  createStepsByWorkspaceId: Record<string, WorkspaceCreateStep[]>;

  activateWorkspace: (input: { workspaceId: string; projectId?: string }) => void;
  activateProject: (input: { projectId: string; workspaceId?: string }) => void;
  /** Changes the selection without activating it. */
  setSelection: (selection: { projectId?: string; workspaceId?: string }) => void;

  /** Replaces every workspace's agent status; a workspace left out is idle. */
  setAgentStatuses: (statusByWorkspaceId: Record<string, WorkspaceAgentStatus>) => void;
  /** Marks a workspace unread; an unread error stays until it is cleared. */
  markUnread: (workspaceId: string, tone: WorkspaceUnreadTone) => void;
  clearUnread: (workspaceId: string) => void;
  setChangeTotals: (workspaceId: string, totals: WorkspaceChangeTotals) => void;

  startCreateSteps: (workspaceId: string) => void;
  applyCreateProgress: (event: CreateProgressEvent) => void;

  /** Drops what is kept about workspaces that are gone. */
  forgetWorkspaces: (workspaceIds: Iterable<string>) => void;
};

const firstCreateSteps = (): WorkspaceCreateStep[] => [
  { id: "worktree", label: "Fetch & create worktree", status: "pending" },
  { id: "context", label: "Link project context", status: "pending" },
  { id: "setup", label: "Run setup script", status: "pending" },
  { id: "complete", label: "Prepare workspace", status: "pending" },
];

/**
 * The selection, and what the UI shows about each workspace besides its
 * daemon record.
 *
 * The selection changes in two ways: an explicit activation (the user, or a
 * flow acting for the user, picks a workspace or project) counts in
 * `activation`, so the shell can react to it (close an overlay, show the
 * workspace's tab); `setSelection` (keeping the selection valid) does not.
 *
 * The Domains that know write the status: Agent the agent status,
 * Notification the unread tone, Git the change totals.
 */
export const workspaceStore = create<WorkspaceStoreState>()(
  immer((set) => ({
    activeProjectId: "",
    activeWorkspaceId: "",
    activation: { count: 0, id: "" },
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    changeTotalsByWorkspaceId: {},
    createStepsByWorkspaceId: {},
    activateWorkspace: ({ workspaceId, projectId }) => {
      set((state) => {
        state.activeWorkspaceId = workspaceId;
        if (projectId !== undefined) state.activeProjectId = projectId;
        state.activation = { count: state.activation.count + 1, id: workspaceId };
      });
    },
    activateProject: ({ projectId, workspaceId }) => {
      set((state) => {
        state.activeProjectId = projectId;
        if (workspaceId !== undefined) state.activeWorkspaceId = workspaceId;
        state.activation = { count: state.activation.count + 1, id: projectId };
      });
    },
    setSelection: ({ projectId, workspaceId }) => {
      set((state) => {
        if (projectId !== undefined) state.activeProjectId = projectId;
        if (workspaceId !== undefined) state.activeWorkspaceId = workspaceId;
      });
    },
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
    startCreateSteps: (workspaceId) => {
      set((state) => {
        state.createStepsByWorkspaceId[workspaceId] ??= firstCreateSteps();
      });
    },
    applyCreateProgress: ({ workspaceId, stepId, label, status, message }) => {
      set((state) => {
        state.createStepsByWorkspaceId[workspaceId] ??= firstCreateSteps();
        const steps = state.createStepsByWorkspaceId[workspaceId];
        const step = { id: stepId, label: label || stepId, status, message: message?.trim() || undefined };
        const index = steps.findIndex((candidate) => candidate.id === stepId);
        if (index >= 0) steps[index] = step;
        else steps.push(step);
      });
    },
    forgetWorkspaces: (workspaceIds) => {
      set((state) => {
        for (const id of workspaceIds) {
          delete state.agentStatusByWorkspaceId[id];
          delete state.unreadToneByWorkspaceId[id];
          delete state.changeTotalsByWorkspaceId[id];
          delete state.createStepsByWorkspaceId[id];
        }
      });
    },
  })),
);

/** The tone that shows what a workspace's agents need; waiting for input comes before unread results. */
export function workspaceTone(status: WorkspaceAgentStatus, unread?: WorkspaceUnreadTone): NotificationTone {
  if (status === "waiting_input") return "waiting_input";
  if (unread === "error") return "failed";
  if (unread === "success") return "done";
  return "none";
}
