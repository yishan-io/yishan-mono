import { AskButton } from "@renderer/ui/common/AskButton";
import { useEffect, useMemo, useState } from "react";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { type SelectionQuote, readSelectionQuote } from "./selectionQuote";

type Props = {
  sessionId: string;
  /** Holds the transcript. */
  container: HTMLElement;
};

/** A small "Ask" button at the text selected in one message; it opens the panel with the text quoted. */
export function SelectionAskButton({ sessionId, container }: Props) {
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

  return (
    <AskButton
      anchorEl={anchorEl}
      onAsk={() => {
        sideQuestionPanelStore.getState().startQuestion(sessionId, selected.quote);
        window.getSelection()?.removeAllRanges();
      }}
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
