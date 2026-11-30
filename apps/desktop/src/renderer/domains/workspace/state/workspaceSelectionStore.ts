import { create } from "zustand";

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

export const workspaceSelectionStore = create<WorkspaceSelectionState>()((set) => ({
  activeProjectId: "",
  activeWorkspaceId: "",
  activation: { count: 0, id: "" },
  activateWorkspace: ({ workspaceId, projectId }) => {
    set((state) => ({
      activeWorkspaceId: workspaceId,
      ...(projectId !== undefined ? { activeProjectId: projectId } : {}),
      activation: { count: state.activation.count + 1, id: workspaceId },
    }));
  },
  activateProject: ({ projectId, workspaceId }) => {
    set((state) => ({
      activeProjectId: projectId,
      ...(workspaceId !== undefined ? { activeWorkspaceId: workspaceId } : {}),
      activation: { count: state.activation.count + 1, id: projectId },
    }));
  },
  setActiveProjectId: (projectId) => set({ activeProjectId: projectId }),
  setActiveWorkspaceId: (workspaceId) => set({ activeWorkspaceId: workspaceId }),
}));
