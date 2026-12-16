import { AskButton } from "@renderer/ui/common/AskButton";
import { useEffect, useState } from "react";

/** The tag of the element each file's diff renders into, in its shadow root. */
const DIFF_ELEMENT_TAG = "diffs-container";

/** The first selected line of a selection; "single" when it is one line. */
const FIRST_SELECTED_LINE = '[data-selected-line="first"], [data-selected-line="single"]';

type Props = {
  /** Holds the diff whose lines are selected. */
  container: HTMLElement;
  /** Changes with each selection, so the button finds its line again. */
  selection: unknown;
  onAskInChat: () => void;
  onAskAside: () => void;
};

/** The Ask buttons above the lines selected in a diff; nothing until the selected line is drawn. */
export function DiffAskButton({ container, selection, onAskInChat, onAskAside }: Props) {
  const [line, setLine] = useState<Element | null>(null);

  useEffect(() => {
    // The diff marks the selected lines after it reports the selection.
    const frame = requestAnimationFrame(() => setLine(selection ? findSelectedLine(container) : null));
    return () => cancelAnimationFrame(frame);
  }, [container, selection]);

  return line ? <AskButton anchorEl={line} onAskInChat={onAskInChat} onAskAside={onAskAside} /> : null;
}

/** The selected line the buttons stand above: its code, after its line number. */
function findSelectedLine(container: HTMLElement): Element | null {
  let found: Element | null = null;
  for (const diff of container.querySelectorAll(DIFF_ELEMENT_TAG)) {
    const lines = diff.shadowRoot?.querySelectorAll(FIRST_SELECTED_LINE);
    if (lines && lines.length > 0) found = lines[lines.length - 1] ?? found;
  }
  return found;
}
