import { create } from "zustand";
import { supportsGitFeatures } from "../../../projectRules";
import { getProject } from "../../../state/projectLookups";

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

/** Closes whatever is open, when the navigator goes away. */
export function closeAllPopups(): void {
  navigatorPopupStore.setState({ popup: null });
}
