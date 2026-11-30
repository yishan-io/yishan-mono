import { type MutableRefObject, type RefObject, useEffect, useRef } from "react";

/** Scrolls a newly created, selected, unpinned tab into view when it is outside the strip. */
export function useScrollNewTabIntoView({
  tabs,
  selectedTabId,
  containerRef,
  tabItemRefs,
}: {
  tabs: { id: string; pinned: boolean }[];
  selectedTabId: string;
  containerRef: RefObject<HTMLDivElement | null>;
  tabItemRefs: MutableRefObject<Record<string, HTMLDivElement | null>>;
}): void {
  const previousSelectedTabIdRef = useRef(selectedTabId);
  const previousTabIdsRef = useRef(new Set(tabs.map((tab) => tab.id)));

  useEffect(() => {
    const previousSelectedTabId = previousSelectedTabIdRef.current;
    const previousTabIds = previousTabIdsRef.current;
    const currentTabIds = new Set(tabs.map((tab) => tab.id));
    const selectedNewlyCreatedTab =
      selectedTabId && selectedTabId !== previousSelectedTabId && !previousTabIds.has(selectedTabId);

    previousSelectedTabIdRef.current = selectedTabId;
    previousTabIdsRef.current = currentTabIds;

    if (!selectedNewlyCreatedTab || !selectedTabId) {
      return;
    }

    const selectedTab = tabs.find((tab) => tab.id === selectedTabId);
    if (!selectedTab || selectedTab.pinned) {
      return;
    }

    const tabsContainer = containerRef.current;
    const selectedTabElement = tabItemRefs.current[selectedTabId];

    if (!tabsContainer || !selectedTabElement) {
      return;
    }

    const containerRect = tabsContainer.getBoundingClientRect();
    const tabRect = selectedTabElement.getBoundingClientRect();
    const isOutsideLeft = tabRect.left < containerRect.left;
    const isOutsideRight = tabRect.right > containerRect.right;

    if (isOutsideLeft || isOutsideRight) {
      selectedTabElement.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [selectedTabId, tabs, containerRef, tabItemRefs]);
}
