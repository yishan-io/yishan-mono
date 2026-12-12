import type { SlashCommand } from "@yishan-io/core/agentChat";
import type { RefObject, SyntheticEvent } from "react";
import { useCallback, useEffect, useRef } from "react";
import {
  focusComposer,
  getComposerCaretOffset,
  getComposerText,
  hasComposerHtml,
  setComposerCaretOffset,
  setComposerContent,
} from "./composerDom";
import { renderComposerHtml } from "./composerText";
import { useComposerComposition } from "./useComposerComposition";

type Input = {
  composerRef: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  value?: string;
  onChange?: (value: string) => void;
  slashCommands: SlashCommand[];
  syncSuggestions: (value: string, caretOffset: number) => void;
  closeSuggestions: () => void;
};

/** Keeps the composer's text and markup in step with its value, without disturbing an IME composition. */
export function useComposerSync({
  composerRef,
  disabled,
  value,
  onChange,
  slashCommands,
  syncSuggestions,
  closeSuggestions,
}: Input) {
  const shouldMoveCaretToEndAfterFileDropRef = useRef(false);
  const composition = useComposerComposition({
    composerRef,
    disabled,
    value,
    onChange,
    closeSuggestions,
  });

  const synchronizeComposer = useCallback(
    (editable: HTMLDivElement, nextValue: string, caretOffset: number) => {
      const nextHtml = renderComposerHtml(nextValue, slashCommands);
      if (shouldSynchronizeComposerMarkup(editable, nextHtml) && !hasComposerHtml(editable, nextHtml)) {
        setComposerContent(editable, nextValue, slashCommands);
        setComposerCaretOffset(editable, caretOffset);
      }
      syncSuggestions(nextValue, caretOffset);
    },
    [slashCommands, syncSuggestions],
  );

  useEffect(() => {
    const editable = composerRef.current;
    if (
      !editable ||
      value === undefined ||
      composition.queueExternalValue(value) ||
      !composition.isReadyToSynchronizeControlledValue
    )
      return;
    const nextHtml = renderComposerHtml(value, slashCommands);
    const shouldMoveCaretToEndAfterFileDrop = shouldMoveCaretToEndAfterFileDropRef.current;
    const shouldSynchronizeDom =
      getComposerText(editable) !== value || shouldSynchronizeComposerMarkup(editable, nextHtml);
    if (!shouldSynchronizeDom || hasComposerHtml(editable, nextHtml)) {
      if (shouldMoveCaretToEndAfterFileDrop) restoreComposerFocusAndCaret(editable, value.length);
      shouldMoveCaretToEndAfterFileDropRef.current = false;
      return;
    }
    if (document.activeElement === editable || shouldMoveCaretToEndAfterFileDrop) {
      setComposerContent(editable, value, slashCommands);
      restoreComposerFocusAndCaret(editable, value.length);
    } else {
      setComposerContent(editable, value, slashCommands);
    }
    shouldMoveCaretToEndAfterFileDropRef.current = false;
  }, [
    composerRef,
    composition.isReadyToSynchronizeControlledValue,
    composition.queueExternalValue,
    slashCommands,
    value,
  ]);

  const handleComposerInput = useCallback(
    (event: SyntheticEvent<HTMLDivElement>) => {
      if (disabled) return;
      const editable = event.currentTarget;
      const nativeEvent = event.nativeEvent as InputEvent;
      if (nativeEvent.inputType === "insertFromDrop") shouldMoveCaretToEndAfterFileDropRef.current = true;
      const inputResult = composition.handleComposerInput(event);
      if (inputResult.kind === "composing") return;
      const caretOffset = getComposerCaretOffset(editable);
      if (inputResult.kind === "queuedExternalValue") {
        synchronizeComposer(editable, inputResult.value, inputResult.value.length);
        return;
      }
      const nextValue = getComposerText(editable);
      if (!inputResult.isDuplicateCompositionEndInput) onChange?.(nextValue);
      if (inputResult.isFinalCompositionInput) {
        syncSuggestions(nextValue, caretOffset);
      } else {
        synchronizeComposer(editable, nextValue, caretOffset);
      }
    },
    [composition, disabled, onChange, syncSuggestions, synchronizeComposer],
  );

  return {
    isComposingRef: composition.isComposingRef,
    handleComposerCompositionStart: composition.handleComposerCompositionStart,
    handleComposerCompositionEnd: composition.handleComposerCompositionEnd,
    handleComposerInput,
  };
}

function restoreComposerFocusAndCaret(editable: HTMLDivElement, caretOffset: number): void {
  focusComposer(editable);
  setComposerCaretOffset(editable, caretOffset);
}

function shouldSynchronizeComposerMarkup(editable: HTMLDivElement, nextHtml: string): boolean {
  return (
    nextHtml.includes("<a ") ||
    nextHtml.includes("<span ") ||
    nextHtml.includes("<br>") ||
    editable.querySelector("a.composer-link, span.composer-slash, span.composer-mention") !== null
  );
}
