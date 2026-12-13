import { type FocusEvent, type RefObject, useEffect, useRef } from "react";

/**
 * Gives the focus to the container when the focused element inside it goes away (a question field after its question
 * was asked), so the container's keys keep working. Spread the result on the container.
 */
export function useKeepFocusInside(containerRef: RefObject<HTMLElement | null>) {
  const hasFocus = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // React reports no blur for an element it removes, so `hasFocus` still holds then.
    const observer = new MutationObserver(() => {
      if (hasFocus.current && document.activeElement === document.body) container.focus({ preventScroll: true });
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [containerRef]);

  return {
    onFocus: () => {
      hasFocus.current = true;
    },
    onBlur: ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>) => {
      hasFocus.current = currentTarget.contains(relatedTarget);
    },
  };
}
