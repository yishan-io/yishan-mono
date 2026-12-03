import type { KeyboardEvent, RefObject } from "react";
import { useRef } from "react";
import { getComposerText, setComposerContent } from "./composerDom";
import type { useSuggestions } from "./useSuggestions";

type Input = {
  composerRef: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  allowEmptySubmit: boolean;
  isComposingRef: RefObject<boolean>;
  menu: ReturnType<typeof useSuggestions>;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => unknown;
};

/** Submits the composer's text, with Enter or from outside. Keys go to the open suggestion menu first. */
export function useComposerSubmit({
  composerRef,
  disabled,
  allowEmptySubmit,
  isComposingRef,
  menu,
  onChange,
  onSubmit,
}: Input) {
  const isSubmittingRef = useRef(false);

  const submit = async () => {
    const editable = composerRef.current;
    // A quick second Enter must not send the same prompt twice.
    if (!editable || !onSubmit || disabled || isSubmittingRef.current) return;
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

  const handleKeyDown = (event: KeyboardEvent) => {
    if (disabled || isComposingRef.current || menu.handleKeyDown(event)) return;
    if (!onSubmit || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    // While a submit runs, Enter keeps its native meaning: a new line in the next draft.
    if (isSubmittingRef.current) return;
    event.preventDefault();
    void submit();
  };

  return { submit, handleKeyDown };
}
