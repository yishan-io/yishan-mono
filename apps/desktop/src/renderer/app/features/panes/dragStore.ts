import { create } from "zustand";

/** The tab being dragged in any tab bar ("" while there is none): drop zones show and tab contents hide meanwhile. */
export const dragStore = create<{ draggedTabId: string }>()(() => ({ draggedTabId: "" }));

export function startTabDrag(tabId: string): void {
  dragStore.setState({ draggedTabId: tabId });
}

export function endTabDrag(): void {
  dragStore.setState({ draggedTabId: "" });
}

export function useIsDraggingTab(): boolean {
  return dragStore((state) => state.draggedTabId !== "");
}
