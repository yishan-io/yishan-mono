import { create } from "zustand";

type HoveredWorkspaceState = {
  /** The workspace row under the pointer, shown in the info popper. */
  hovered: { workspaceId: string; anchorEl: HTMLElement } | null;
};

const CLOSE_DELAY_MS = 120;

export const hoveredWorkspaceStore = create<HoveredWorkspaceState>(() => ({ hovered: null }));

let closeTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows the info popper for one workspace row. */
export function hoverWorkspace(workspaceId: string, anchorEl: HTMLElement): void {
  keepWorkspaceHovered();
  hoveredWorkspaceStore.setState({ hovered: { workspaceId, anchorEl } });
}

/** Keeps the info popper open, as when the pointer moves into it. */
export function keepWorkspaceHovered(): void {
  clearTimeout(closeTimer);
}

/** Closes the info popper after a short delay. */
export function unhoverWorkspace(): void {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => hoveredWorkspaceStore.setState({ hovered: null }), CLOSE_DELAY_MS);
}

/** Closes the info popper at once, when the navigator goes away. */
export function resetHoveredWorkspace(): void {
  clearTimeout(closeTimer);
  hoveredWorkspaceStore.setState({ hovered: null });
}
