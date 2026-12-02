import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type SplitPaneStateSlice, collectLeaves } from "../../state/split-pane";
import type { RegisterPaneContent } from "./paneContent";

export type PaneRect = { left: number; top: number; width: number; height: number };

export type TabPlacement = {
  paneId: string;
  selected: boolean;
  activePane: boolean;
  rect: PaneRect | null;
};

function getPaneRect(element: HTMLDivElement): PaneRect {
  const bounds = element.getBoundingClientRect();
  return { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
}

export function arePaneRectsEqual(left: PaneRect | null, right: PaneRect | null): boolean {
  if (!left || !right) return left === right;
  return (
    left.left === right.left && left.top === right.top && left.width === right.width && left.height === right.height
  );
}

/** Measures the content box of every pane and tells where each tab shows. */
export function usePlacements(layout: SplitPaneStateSlice | undefined) {
  const [panePlaceholders, setPanePlaceholders] = useState<Record<string, HTMLDivElement>>({});
  const [layoutVersion, setLayoutVersion] = useState(0);
  const observedRectByPaneIdRef = useRef<Record<string, PaneRect>>({});

  const registerContent = useCallback<RegisterPaneContent>((paneId, element) => {
    setPanePlaceholders((previous) => {
      if (previous[paneId] === (element ?? undefined)) return previous;
      const { [paneId]: _replaced, ...others } = previous;
      return element ? { ...others, [paneId]: element } : others;
    });
  }, []);

  const placements = useMemo(() => {
    void layoutVersion;
    const result = new Map<string, TabPlacement>();
    if (!layout) return result;
    for (const pane of collectLeaves(layout.root)) {
      const placeholder = panePlaceholders[pane.id];
      const rect = placeholder ? getPaneRect(placeholder) : null;
      for (const tabId of pane.tabIds) {
        result.set(tabId, {
          paneId: pane.id,
          selected: tabId === pane.selectedTabId,
          activePane: pane.id === layout.activePaneId,
          rect,
        });
      }
    }
    return result;
  }, [layout, panePlaceholders, layoutVersion]);

  useLayoutEffect(() => {
    const observedElements = Object.values(panePlaceholders);
    if (observedElements.length === 0 || typeof ResizeObserver !== "function") {
      return;
    }

    const paneIdByElement = new Map<HTMLDivElement, string>();
    const observedRectByPaneId: Record<string, PaneRect> = {};
    for (const [paneId, element] of Object.entries(panePlaceholders)) {
      paneIdByElement.set(element, paneId);
      observedRectByPaneId[paneId] = getPaneRect(element);
    }
    observedRectByPaneIdRef.current = observedRectByPaneId;

    const resizeObserver = new ResizeObserver((entries) => {
      let hasGeometryChanged = false;
      for (const entry of entries) {
        const paneId = paneIdByElement.get(entry.target as HTMLDivElement);
        if (!paneId) {
          continue;
        }
        const nextRect = getPaneRect(entry.target as HTMLDivElement);
        const previousRect = observedRectByPaneIdRef.current[paneId];
        if (previousRect && arePaneRectsEqual(previousRect, nextRect)) {
          continue;
        }
        observedRectByPaneIdRef.current[paneId] = nextRect;
        hasGeometryChanged = true;
      }
      if (hasGeometryChanged) {
        setLayoutVersion((version) => version + 1);
      }
    });

    for (const element of observedElements) {
      resizeObserver.observe(element);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [panePlaceholders]);

  return { placements, registerContent };
}
