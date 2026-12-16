import { type RefObject, useEffect } from "react";
import { composerInboxStore } from "../../../state/composerInboxStore";
import type { RichComposerHandle } from "./composer/RichComposer";

/**
 * Focuses the composer, with the caret after its text, when text sent to the chat asked for it (a quote to
 * ask about). It waits until the composer has taken the text and can be typed in.
 */
export function useInboxFocus(tabId: string, composerRef: RefObject<RichComposerHandle | null>, canFocus: boolean) {
  const isRequested = composerInboxStore((state) => state.focusRequested[tabId] === true);
  const hasWaitingText = composerInboxStore((state) => Boolean(state.pendingText[tabId]));

  useEffect(() => {
    if (!isRequested || hasWaitingText || !canFocus) return;
    composerRef.current?.focusAtEnd();
    composerInboxStore.getState().clearFocus(tabId);
  }, [canFocus, composerRef, hasWaitingText, isRequested, tabId]);
}
