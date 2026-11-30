import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * The selected project and workspace.
 *
 * Two kinds of change: an explicit activation (the user, or a flow acting for
 * the user, picks a workspace or project) counts in `activation`, so the shell
 * can react to it (close an overlay, show the workspace's tab); keeping the
 * selection valid (workspaceListSync) sets the ids silently.
 */
export type WorkspaceSelectionState = {
  activeProjectId: string;
  activeWorkspaceId: string;
  /** The latest explicit activation; `count` grows by one per activation. */
  activation: { count: number; id: string };
  activateWorkspace: (input: { workspaceId: string; projectId?: string }) => void;
  activateProject: (input: { projectId: string; workspaceId?: string }) => void;
  setActiveProjectId: (projectId: string) => void;
  setActiveWorkspaceId: (workspaceId: string) => void;
};

export const workspaceSelectionStore = create<WorkspaceSelectionState>()(
  immer((set) => ({
    activeProjectId: "",
    activeWorkspaceId: "",
    activation: { count: 0, id: "" },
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
    setActiveProjectId: (projectId) => {
      set((state) => {
        state.activeProjectId = projectId;
      });
    },
    setActiveWorkspaceId: (workspaceId) => {
      set((state) => {
        state.activeWorkspaceId = workspaceId;
      });
    },
  })),
);
