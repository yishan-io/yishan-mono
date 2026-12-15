import type { Virtualizer } from "@tanstack/react-virtual";
import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { useEffect, useRef, useState } from "react";
import { agentChatStore } from "../../../state/agentChatStore";
import { transcriptJumpStore } from "../../../state/transcriptJumpStore";
import { rowIndexOfMessage } from "./jumpTarget";
import { unpinTranscript } from "./useTranscriptScrollFollow";

/** How long a row shown by a jump stays marked. */
const HIGHLIGHT_MS = 2000;

/**
 * Scrolls the transcript to the message a jump asks for and marks its row for a moment. It returns
 * the marked row's id.
 */
export function useTranscriptJump(
  tabId: string,
  rows: readonly TranscriptRow[],
  virtualizer: Virtualizer<HTMLDivElement, Element>,
): string | null {
  const jump = transcriptJumpStore((state) => (state.jump?.tabId === tabId ? state.jump : null));
  const [highlighted, setHighlighted] = useState<string | null>(null);
  // Rows change while the chat streams; a jump runs once, when it is asked for.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const virtualizerRef = useRef(virtualizer);
  virtualizerRef.current = virtualizer;

  useEffect(() => {
    if (!jump) return;
    const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
    const index = rowIndexOfMessage(rowsRef.current, messages, jump.messageId);
    const row = rowsRef.current[index];
    if (!row) return;
    unpinTranscript(tabId);
    virtualizerRef.current.scrollToIndex(index, { align: "center" });
    setHighlighted(row.id);
    const timer = window.setTimeout(() => setHighlighted(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [jump, tabId]);

  return highlighted;
}
