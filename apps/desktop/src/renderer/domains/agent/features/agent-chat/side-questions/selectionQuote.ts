import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";

/** Each transcript row carries its message id in this attribute. */
const MESSAGE_ID_ATTRIBUTE = "data-message-id";

export type SelectionQuote = { quote: SideQuestionQuote; range: Range };

/** The text selected inside one message of the container; null for anything else. */
export function readSelectionQuote(container: HTMLElement): SelectionQuote | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const message = closestMessage(range.commonAncestorContainer);
  const text = selection.toString().trim();
  if (!message || !container.contains(message) || !text) return null;
  const messageId = message.getAttribute(MESSAGE_ID_ATTRIBUTE);
  return { quote: { text, ...(messageId ? { messageId } : {}) }, range };
}

function closestMessage(node: Node): Element | null {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest(`[${MESSAGE_ID_ATTRIBUTE}]`) ?? null;
}
