import type { KeyboardEvent, RefObject } from "react";
import { useRef } from "react";
import { getComposerText, setComposerContent } from "./composerDom";
import type { useSuggestions } from "./useSuggestions";

type Input = {
  disabled: boolean;
  allowEmptySubmit: boolean;
  isComposingRef: RefObject<boolean>;
  menu: ReturnType<typeof useSuggestions>;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => unknown;
};

/** The composer's key handler: keys go to the open suggestion menu first, then Enter submits. */
export function useComposerKeyDown({ disabled, allowEmptySubmit, isComposingRef, menu, onChange, onSubmit }: Input) {
  const isSubmittingRef = useRef(false);

  return async (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || isComposingRef.current || menu.handleKeyDown(event)) return;
    if (!onSubmit || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    // A quick second Enter must not send the same prompt twice.
    if (isSubmittingRef.current) return;

    event.preventDefault();
    const editable = event.currentTarget;
    const value = getComposerText(editable).trim();
    if (!value && !allowEmptySubmit) return;

    isSubmittingRef.current = true;
    try {
      // `false` means the caller reported a failure; the draft stays for a retry.
      if ((await onSubmit(value)) === false) return;
    } catch {
      return;
    } finally {
      isSubmittingRef.current = false;
    }
    // Clear the DOM itself: the controlled value may wait for an IME's final input event,
    // but a sent draft must not stay visible.
    setComposerContent(editable, "");
    onChange?.("");
    menu.close();
  };
}
