/**
 * Returns true when an event target is an editable element (input, textarea, select, or contentEditable).
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  const targetElement = target instanceof HTMLElement ? target : target instanceof Node ? target.parentElement : null;

  if (!targetElement) {
    return false;
  }

  if (targetElement.isContentEditable || Boolean(targetElement.closest("[contenteditable='true']"))) {
    return true;
  }

  const tagName = targetElement.tagName.toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }

  return Boolean(targetElement.closest("input, textarea, select"));
}

/**
 * Returns true when the current browser active element is editable.
 */
export function isEditableActiveElement(): boolean {
  if (typeof document === "undefined") {
    return false;
  }

  return isEditableTarget(document.activeElement);
}
