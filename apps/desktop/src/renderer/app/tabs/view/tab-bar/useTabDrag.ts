import { type DragEvent, useState } from "react";
import { dragStore, endTabDrag, startTabDrag } from "../../state/dragStore";
import { splitPaneStore } from "../../state/splitPaneStore";
import type { Tab } from "../../state/tab-list";

type DropTarget = { tabId: string; position: "before" | "after" };

/** Near the right edge of the strip a dragged tab goes to the end. */
const TRAILING_EDGE_PX = 24;

/** Reorders the tabs of one pane by dragging them. */
export function useTabDrag(workspaceId: string, paneId: string, tabs: Tab[]) {
  const draggedTabId = dragStore((state) => state.draggedTabId);
  const draggedTab = tabs.find((tab) => tab.id === draggedTabId);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const end = () => {
    endTabDrag();
    setDropTarget(null);
  };

  const reorder = (target: DropTarget) => {
    splitPaneStore.getState().reorderTab(workspaceId, paneId, draggedTabId, target.tabId, target.position);
  };

  /** After the last tab of the dragged tab's group, so pinned and unpinned tabs stay apart. */
  const getTrailingTarget = (): DropTarget | null => {
    const last = tabs.filter((tab) => tab.pinned === draggedTab?.pinned && tab.id !== draggedTabId).at(-1);
    return last ? { tabId: last.id, position: "after" } : null;
  };

  const handleDragStart = (event: DragEvent, tab: Tab) => {
    setDropTarget(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", tab.id);
    event.dataTransfer.setData("application/x-tab-id", tab.id);
    startTabDrag(tab.id);
  };

  const handleDragOver = (event: DragEvent, tab: Tab) => {
    if (!draggedTab || draggedTabId === tab.id) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const position = event.clientX < rect.left + rect.width / 2 ? "before" : "after";
    setDropTarget({ tabId: tab.id, position });
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: DragEvent, tab: Tab) => {
    event.preventDefault();
    event.stopPropagation();
    if (draggedTab && draggedTabId !== tab.id) {
      reorder({ tabId: tab.id, position: dropTarget?.tabId === tab.id ? dropTarget.position : "before" });
    }
    end();
  };

  const handleStripDragOver = (event: DragEvent) => {
    if (!draggedTab || draggedTab.pinned) return;
    if (event.clientX < event.currentTarget.getBoundingClientRect().right - TRAILING_EDGE_PX) return;
    const target = getTrailingTarget();
    if (!target) return;
    event.preventDefault();
    setDropTarget(target);
    event.dataTransfer.dropEffect = "move";
  };

  const handleStripDrop = (event: DragEvent) => {
    const target = dropTarget ?? getTrailingTarget();
    if (draggedTab && !draggedTab.pinned && target) {
      event.preventDefault();
      reorder(target);
    }
    end();
  };

  return {
    getTabProps: (tab: Tab) => ({
      draggable: true,
      dropPosition: draggedTab && dropTarget?.tabId === tab.id ? dropTarget.position : undefined,
      onDragStart: (event: DragEvent) => handleDragStart(event, tab),
      onDragOver: (event: DragEvent) => handleDragOver(event, tab),
      onDrop: (event: DragEvent) => handleDrop(event, tab),
      onDragEnd: end,
      dragged: draggedTabId === tab.id,
    }),
    stripProps: { onDragOver: handleStripDragOver, onDrop: handleStripDrop },
  };
}
