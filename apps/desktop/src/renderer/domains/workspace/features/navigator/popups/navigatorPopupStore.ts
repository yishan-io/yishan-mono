import { create } from "zustand";
import { isFolderWorkspace } from "../../../project/localFolder";
import { supportsGitFeatures } from "../../../project/projectRules";
import { getProject, getVisibleProjects } from "../../../state/projectLookups";
import { getWorkspace } from "../../../state/workspaceLookups";
import { workspaceSelectionStore } from "../../../state/workspaceSelectionStore";

/** Where a menu opens: at an element or at the pointer. */
type MenuAnchor = { anchorEl: HTMLElement } | { anchorPosition: { top: number; left: number } };

/** The menu or dialog the navigator shows; only one is open at a time. */
export type NavigatorPopup =
  | { kind: "projectMenu"; projectId: string; anchor: MenuAnchor }
  | { kind: "workspaceMenu"; workspaceId: string; anchor: MenuAnchor }
  | { kind: "projectConfig"; projectId: string }
  | { kind: "deleteProject"; projectId: string }
  | { kind: "createWorkspace"; projectId: string }
  | { kind: "renameWorkspace"; projectId: string; workspaceId: string }
  | { kind: "deleteWorkspace"; workspaceId: string };

type PopupState = {
  popup: NavigatorPopup | null;
};

export const navigatorPopupStore = create<PopupState>(() => ({ popup: null }));

/** Reads the open popup when it is of one kind. */
export function usePopup<Kind extends NavigatorPopup["kind"]>(kind: Kind) {
  return navigatorPopupStore((state) =>
    state.popup?.kind === kind ? (state.popup as Extract<NavigatorPopup, { kind: Kind }>) : null,
  );
}

export function openPopup(popup: NavigatorPopup): void {
  navigatorPopupStore.setState({ popup });
}

/** Closes the popup of one kind; another one opened since then stays. */
export function closePopup(kind: NavigatorPopup["kind"]): void {
  if (navigatorPopupStore.getState().popup?.kind === kind) navigatorPopupStore.setState({ popup: null });
}

/** Opens the create-workspace dialog; projects without git have no worktrees, so nothing opens for them. */
export function openCreateWorkspace(projectId: string): void {
  if (!supportsGitFeatures(getProject(projectId)?.sourceType)) return;
  openPopup({ kind: "createWorkspace", projectId });
}

/** Opens the create-workspace dialog for the selected project, else the first one shown. */
export function openCreateWorkspaceDialog(): void {
  const { activeProjectId, activeWorkspaceId } = workspaceSelectionStore.getState();
  const workspace = getWorkspace(activeWorkspaceId);
  if (isFolderWorkspace(workspace)) return;
  const projectId = activeProjectId || workspace?.projectId || getVisibleProjects()[0]?.id;
  if (projectId) openCreateWorkspace(projectId);
}

/** Closes whatever is open, when the navigator comes or goes. */
export function closeAllPopups(): void {
  navigatorPopupStore.setState({ popup: null });
}
