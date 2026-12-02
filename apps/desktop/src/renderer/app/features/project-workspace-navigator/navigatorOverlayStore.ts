import { getProject, supportsGitFeatures } from "@renderer/domains/workspace";
import { create } from "zustand";

/** Where a menu opens: at an element or at the pointer. */
type MenuAnchor = { anchorEl: HTMLElement } | { anchorPosition: { top: number; left: number } };

/** The menu or dialog the navigator shows; only one is open at a time. */
export type NavigatorOverlay =
  | { kind: "projectMenu"; projectId: string; anchor: MenuAnchor }
  | { kind: "workspaceMenu"; workspaceId: string; anchor: MenuAnchor }
  | { kind: "projectConfig"; projectId: string }
  | { kind: "deleteProject"; projectId: string }
  | { kind: "createWorkspace"; projectId: string }
  | { kind: "renameWorkspace"; projectId: string; workspaceId: string }
  | { kind: "deleteWorkspace"; workspaceId: string };

type NavigatorOverlayState = {
  overlay: NavigatorOverlay | null;
  /** The workspace row under the pointer, shown in the info popper. */
  hovered: { workspaceId: string; anchorEl: HTMLElement } | null;
};

const INITIAL_STATE: NavigatorOverlayState = { overlay: null, hovered: null };
const HOVER_CLOSE_DELAY_MS = 120;

export const navigatorOverlayStore = create<NavigatorOverlayState>(() => INITIAL_STATE);

/** Reads the open overlay when it is of one kind. */
export function useNavigatorOverlay<Kind extends NavigatorOverlay["kind"]>(kind: Kind) {
  return navigatorOverlayStore((state) =>
    state.overlay?.kind === kind ? (state.overlay as Extract<NavigatorOverlay, { kind: Kind }>) : null,
  );
}

export function openNavigatorOverlay(overlay: NavigatorOverlay): void {
  navigatorOverlayStore.setState({ overlay });
}

/** Closes the overlay of one kind; another one opened since then stays. */
export function closeNavigatorOverlay(kind: NavigatorOverlay["kind"]): void {
  if (navigatorOverlayStore.getState().overlay?.kind === kind) navigatorOverlayStore.setState({ overlay: null });
}

/** Opens the create-workspace dialog; projects without git have no worktrees, so nothing opens for them. */
export function openCreateWorkspace(projectId: string): void {
  if (!supportsGitFeatures(getProject(projectId)?.sourceType)) return;
  openNavigatorOverlay({ kind: "createWorkspace", projectId });
}

let hoverCloseTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows the info popper for one workspace row. */
export function hoverWorkspace(workspaceId: string, anchorEl: HTMLElement): void {
  keepWorkspaceHovered();
  navigatorOverlayStore.setState({ hovered: { workspaceId, anchorEl } });
}

/** Keeps the info popper open, as when the pointer moves into it. */
export function keepWorkspaceHovered(): void {
  clearTimeout(hoverCloseTimer);
}

/** Closes the info popper after a short delay. */
export function unhoverWorkspace(): void {
  clearTimeout(hoverCloseTimer);
  hoverCloseTimer = setTimeout(() => navigatorOverlayStore.setState({ hovered: null }), HOVER_CLOSE_DELAY_MS);
}

/** Closes everything, when the navigator goes away. */
export function resetNavigatorOverlays(): void {
  clearTimeout(hoverCloseTimer);
  navigatorOverlayStore.setState(INITIAL_STATE);
}
