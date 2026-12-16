import { AskButton } from "@renderer/ui/common/AskButton";
import { useEffect, useMemo, useState } from "react";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { askInChat } from "./askInChat";
import { readSelectionQuote, type SelectionQuote } from "./selectionQuote";

type Props = {
  sessionId: string;
  /** Holds the transcript. */
  container: HTMLElement;
  /** The chat has a composer to quote the text into. */
  canAskInChat: boolean;
  /** The chat answers side questions. */
  canAskAside: boolean;
};

/**
 * Small Ask buttons at the text selected in one message: one quotes the text into the composer, the
 * other opens the side question panel with the text quoted.
 */
export function SelectionAskButton({ sessionId, container, canAskInChat, canAskAside }: Props) {
  const selected = useSelectionQuote(container);
  const anchorEl = useMemo(
    () =>
      selected && {
        getBoundingClientRect: () => selected.range.getBoundingClientRect(),
        // Lets the button follow the text while the transcript scrolls.
        contextElement: selected.range.startContainer.parentElement ?? undefined,
      },
    [selected],
  );
  if (!selected) return null;

  const done = () => window.getSelection()?.removeAllRanges();
  return (
    <AskButton
      anchorEl={anchorEl}
      onAskInChat={
        canAskInChat
          ? () => {
              done();
              askInChat(sessionId, selected.quote);
            }
          : undefined
      }
      onAskAside={
        canAskAside
          ? () => {
              sideQuestionPanelStore.getState().startQuestion(sessionId, selected.quote);
              done();
            }
          : undefined
      }
    />
  );
}

/** The finished selection in the container: nothing while the user still drags. */
function useSelectionQuote(container: HTMLElement): SelectionQuote | null {
  const [selected, setSelected] = useState<SelectionQuote | null>(null);

  useEffect(() => {
    let isPointerDown = false;
    const read = () => {
      if (!isPointerDown) setSelected(readSelectionQuote(container));
    };
    const handlePointerDown = () => {
      isPointerDown = true;
    };
    const handlePointerEnd = () => {
      isPointerDown = false;
      read();
    };
    const handleSelectionChange = () => {
      if (window.getSelection()?.isCollapsed ?? true) setSelected(null);
      else read();
    };
    container.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      container.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, [container]);

  return selected;
}
