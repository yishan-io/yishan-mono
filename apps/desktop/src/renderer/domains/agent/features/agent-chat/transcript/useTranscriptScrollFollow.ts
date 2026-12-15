import { useVirtualizer } from "@tanstack/react-virtual";
import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { useCallback, useEffect, useRef, useState } from "react";

const BOTTOM_SCROLL_THRESHOLD_PX = 48;
const MESSAGE_ESTIMATED_HEIGHT_PX = 180;
const MESSAGE_VIRTUALIZER_OVERSCAN = 5;

const savedScrollTopByTabId = new Map<string, number>();
const savedRenderedItemCountByTabId = new Map<string, number>();
const wasPinnedToBottomByTabId = new Map<string, boolean>();

type UseTranscriptScrollFollowInput = {
  tabId: string;
  isActive: boolean;
  rows: readonly TranscriptRow[];
  renderedItemCount: number;
};

/** Stops following the latest message until the user scrolls back down, as a jump to an older message must. */
export function unpinTranscript(tabId: string): void {
  wasPinnedToBottomByTabId.set(tabId, false);
}

function isScrolledNearBottom(element: HTMLDivElement): boolean {
  return element.scrollHeight - element.clientHeight - element.scrollTop <= BOTTOM_SCROLL_THRESHOLD_PX;
}

/** Virtualizes transcript rows and keeps the transcript pinned to the latest message and remembers scroll state per tab. */
export function useTranscriptScrollFollow({
  tabId,
  isActive,
  rows,
  renderedItemCount,
}: UseTranscriptScrollFollowInput) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const rowIdsRef = useRef<string[]>([]);
  rowIdsRef.current = rows.map((row) => row.id);
  const getVirtualMessageKey = useCallback((index: number) => rowIdsRef.current[index] ?? index, []);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => MESSAGE_ESTIMATED_HEIGHT_PX,
    overscan: MESSAGE_VIRTUALIZER_OVERSCAN,
    getItemKey: getVirtualMessageKey,
  });
  const virtualMessages = virtualizer.getVirtualItems();
  const virtualMessageTotalSize = virtualizer.getTotalSize();
  const wasActiveRef = useRef(false);
  const hasRenderedTranscriptRef = useRef(false);
  const programmaticScrollRef = useRef(false);
  const previousRenderedItemCountRef = useRef(renderedItemCount);
  const [isScrollToBottomVisible, setIsScrollToBottomVisible] = useState(false);

  const updateSavedScrollState = useCallback(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }

    savedScrollTopByTabId.set(tabId, element.scrollTop);
    savedRenderedItemCountByTabId.set(tabId, renderedItemCount);

    const isProgrammaticScroll = programmaticScrollRef.current;
    programmaticScrollRef.current = false;
    // A programmatic scroll-to-bottom can land short of the true bottom while
    // virtual rows are still unmeasured (estimate-sized); evaluating
    // isScrolledNearBottom against the later re-measured scrollHeight would
    // poison the pinned flag and stop the follow-scroll. Treat it as a pin.
    if (isProgrammaticScroll) {
      wasPinnedToBottomByTabId.set(tabId, true);
    } else {
      wasPinnedToBottomByTabId.set(tabId, isScrolledNearBottom(element));
    }

    // Programmatic pins always land at the bottom, so they never drive the
    // scroll-to-bottom button; only user scrolls do.
    if (!isProgrammaticScroll && rows.length > 0) {
      setIsScrollToBottomVisible(!isScrolledNearBottom(element));
    }
  }, [rows.length, renderedItemCount, tabId]);
  const scrollToLatestMessage = useCallback(() => {
    const element = scrollRef.current;
    if (!element || renderedItemCount === 0) {
      return;
    }

    // Already at the exact bottom: scrolling is a no-op, so no scroll event
    // will fire to consume the programmatic marker. Skip entirely — leaving the
    // marker set would misattribute the next user scroll as programmatic, and
    // clearing it here would break the same-frame case where an earlier scroll
    // that DID move still needs its own marker for the event it will dispatch.
    const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
    if (element.scrollTop >= maxScrollTop - 1) {
      wasPinnedToBottomByTabId.set(tabId, true);
      return;
    }

    programmaticScrollRef.current = true;
    wasPinnedToBottomByTabId.set(tabId, true);
    bottomSentinelRef.current?.scrollIntoView?.({ block: "end" });
    element.scrollTop = element.scrollHeight;
  }, [renderedItemCount, tabId]);

  const handleScrollToBottomClick = useCallback(() => {
    scrollToLatestMessage();
    setIsScrollToBottomVisible(false);
  }, [scrollToLatestMessage]);

  useEffect(() => {
    const element = scrollRef.current;
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isActive;

    if (wasActive && !isActive && element) {
      savedScrollTopByTabId.set(tabId, element.scrollTop);
      savedRenderedItemCountByTabId.set(tabId, renderedItemCount);
      wasPinnedToBottomByTabId.set(tabId, isScrolledNearBottom(element));
      return;
    }

    if (!isActive || wasActive || !element) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollToLatestMessage();
      setIsScrollToBottomVisible(false);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isActive, renderedItemCount, scrollToLatestMessage, tabId]);

  useEffect(() => {
    if (rows.length === 0) {
      setIsScrollToBottomVisible(false);
      return;
    }

    const isInitialTranscriptRender = !hasRenderedTranscriptRef.current;
    hasRenderedTranscriptRef.current = true;
    if (!isActive) {
      return;
    }
    if (!isInitialTranscriptRender && !(wasPinnedToBottomByTabId.get(tabId) ?? true)) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollToLatestMessage();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [rows, scrollToLatestMessage, tabId, isActive]);

  useEffect(() => {
    const previousRenderedItemCount = previousRenderedItemCountRef.current;
    previousRenderedItemCountRef.current = renderedItemCount;

    if (!isActive || renderedItemCount === 0 || renderedItemCount === previousRenderedItemCount) {
      return;
    }

    if (!(wasPinnedToBottomByTabId.get(tabId) ?? true)) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollToLatestMessage();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isActive, renderedItemCount, scrollToLatestMessage, tabId]);

  useEffect(() => {
    if (!isActive || virtualMessageTotalSize === 0 || !(wasPinnedToBottomByTabId.get(tabId) ?? true)) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollToLatestMessage();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isActive, scrollToLatestMessage, tabId, virtualMessageTotalSize]);

  return {
    scrollRef,
    bottomSentinelRef,
    virtualizer,
    virtualMessages,
    virtualMessageTotalSize,
    isScrollToBottomVisible,
    updateSavedScrollState,
    handleScrollToBottomClick,
  };
}
