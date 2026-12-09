import { create } from "zustand";
import { getProject, getVisibleProjects, isGitProject } from "../../../queries/projectLookups";
import { getWorkspace } from "../../../queries/workspaceLookups";
import { workspaceStore } from "../../../state/workspaceStore";

/** Where a menu opens: at an element or at the pointer. */
type MenuAnchor = { anchorEl: HTMLElement } | { anchorPosition: { top: number; left: number } };

/** The menu or dialog the navigator shows; only one is open at a time. */
export type NavigatorPopup =
  | { kind: "projectMenu"; projectId: string; anchor: MenuAnchor }
  | { kind: "workspaceMenu"; workspaceId: string; anchor: MenuAnchor }
  | { kind: "projectConfig"; projectId: string }
  | { kind: "deleteProject"; projectId: string }
  | { kind: "upgradeProject"; projectId: string }
  | { kind: "createWorkspace"; projectId: string }
  | { kind: "renameWorkspace"; workspaceId: string }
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

/** Opens the create-workspace dialog. */
export function openCreateWorkspaceFor(projectId: string): void {
  openPopup({ kind: "createWorkspace", projectId });
}

/**
 * Opens the create-workspace dialog for the selected project, else the first git project shown. A folder project has
 * no more workspaces, so nothing opens while one is selected.
 */
export function openCreateWorkspace(): void {
  const { activeProjectId, activeWorkspaceId } = workspaceStore.getState();
  const workspace = getWorkspace(activeWorkspaceId);
  const projectId = activeProjectId || workspace?.projectId || getVisibleProjects().find(isGitProject)?.id;
  if (projectId && isGitProject(getProject(projectId))) openCreateWorkspaceFor(projectId);
}

/** Closes whatever is open, when the navigator comes or goes. */
export function closeAllPopups(): void {
  navigatorPopupStore.setState({ popup: null });
}
