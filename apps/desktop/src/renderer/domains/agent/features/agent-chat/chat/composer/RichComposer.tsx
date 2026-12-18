import { Box, Typography } from "@mui/material";
import type { FileTreeDragEntry } from "@renderer/domains/files";
import type { SlashCommand } from "@yishan-io/core/agentChat";
import type { ClipboardEvent, SyntheticEvent } from "react";
import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";
import { ComposerSuggestionMenu } from "./ComposerSuggestionMenu";
import {
  focusComposer,
  getComposerCaretOffset,
  getComposerText,
  insertComposerPlainText,
  setComposerCaretOffset,
} from "./composerDom";
import { useComposerFileDrop } from "./useComposerFileDrop";
import { useComposerSubmit } from "./useComposerSubmit";
import { useComposerSync } from "./useComposerSync";
import { useSuggestions } from "./useSuggestions";

/** Imperative controls exposed by a rich composer. */
export type RichComposerHandle = {
  /** Focuses the composer text input. */
  focus: () => void;
  /** Focuses the composer text input with the caret after all its text. */
  focusAtEnd: () => void;
  /** Submits what is typed, as Enter does. */
  submit: () => void;
};

const NO_SUBAGENTS: SlashCommand[] = [];

type RichComposerProps = {
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => unknown;
  minHeight?: number;
  disabled?: boolean;
  slashCommands?: SlashCommand[];
  focusShortcutHint?: string;
  /** Allow Enter to submit even when the composer text is empty (e.g. when attachments are present). */
  allowEmptySubmit?: boolean;
  onFilesDrop?: (entries: FileTreeDragEntry[]) => void;
  onPasteBlock?: (text: string) => void;
  onImagesPaste?: (files: File[]) => void;
  /** The workspace whose files can be mentioned with @. */
  mentionWorkspaceId?: string;
  /** Called with the selected file path when a mention is inserted. */
  onMentionFile?: (path: string, isDirectory: boolean) => void;
  /** Subagents offered with @ before the files, inserted as text. */
  mentionSubagents?: SlashCommand[];
  /** What the user will likely say next: shown in place of the placeholder; Tab or → puts it in. */
  suggestion?: string | null;
  /** Tells, while a suggestion shows, how to take it. */
  suggestionHint?: string;
};

/** Rich text-like contenteditable composer with token highlighting and slash command completion. */
export const RichComposer = forwardRef<RichComposerHandle, RichComposerProps>(function RichComposer(
  {
    placeholder,
    value,
    onChange,
    onSubmit,
    minHeight = 84,
    disabled = false,
    slashCommands = [],
    focusShortcutHint,
    allowEmptySubmit = false,
    onFilesDrop,
    onPasteBlock,
    onImagesPaste,
    mentionWorkspaceId,
    onMentionFile,
    mentionSubagents = NO_SUBAGENTS,
    suggestion,
    suggestionHint,
  },
  ref,
) {
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [isComposerFocused, setIsComposerFocused] = useState(false);

  const menu = useSuggestions({
    composerRef,
    disabled,
    slashCommands,
    mentionWorkspaceId,
    mentionSubagents,
    onChange,
    onMentionFile,
  });
  const { sync: syncSuggestions } = menu;
  const { handleComposerCompositionStart, handleComposerCompositionEnd, handleComposerInput, isComposingRef } =
    useComposerSync({
      composerRef,
      disabled,
      value,
      onChange,
      slashCommands,
      syncSuggestions,
      closeSuggestions: menu.close,
    });

  const { isDragOver, handleDragEnter, handleDragLeave, handleDragOver, handleDrop } = useComposerFileDrop({
    onFilesDrop,
  });

  const { submit, handleKeyDown } = useComposerSubmit({
    composerRef,
    disabled,
    allowEmptySubmit,
    isComposingRef,
    menu,
    onChange,
    onSubmit,
    suggestion: disabled ? null : suggestion,
    slashCommands,
  });
  const showsSuggestion = Boolean(suggestion) && !disabled && !value;
  const cornerHint = !isComposerFocused
    ? focusShortcutHint
    : showsSuggestion && suggestionHint
      ? suggestionHint
      : undefined;

  useImperativeHandle(ref, () => ({
    focus: () => {
      if (composerRef.current) {
        focusComposer(composerRef.current);
      }
    },
    focusAtEnd: () => {
      const editable = composerRef.current;
      if (!editable) return;
      focusComposer(editable);
      setComposerCaretOffset(editable, getComposerText(editable).length);
    },
    submit: () => void submit(),
  }));

  const handleComposerSelectionChange = useCallback(
    (event: SyntheticEvent<HTMLDivElement>) => {
      // Escape never changes a selection; without this guard the keyup after an Escape
      // keydown reopens the just-dismissed suggestion menu (caret is still in the token).
      if ((event.nativeEvent as KeyboardEventInit).key === "Escape") {
        return;
      }
      if (isComposingRef.current) {
        return;
      }
      const editable = event.currentTarget;
      syncSuggestions(getComposerText(editable), getComposerCaretOffset(editable));
    },
    [isComposingRef, syncSuggestions],
  );

  const handleComposerPaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
      if (disabled) {
        return;
      }
      event.preventDefault();
      const images = Array.from(event.clipboardData.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (onImagesPaste && images.length > 0) {
        onImagesPaste(images);
        return;
      }
      const plainText = event.clipboardData.getData("text/plain");
      if (onPasteBlock && plainText.includes("\n") && plainText.split("\n").filter((l) => l.trim()).length >= 2) {
        onPasteBlock(plainText);
        return;
      }
      insertComposerPlainText(plainText);
    },
    [disabled, onImagesPaste, onPasteBlock],
  );

  return (
    <>
      <Box sx={{ position: "relative" }}>
        {!disabled && cornerHint ? (
          <Typography
            variant="caption"
            sx={{
              position: "absolute",
              top: 6,
              right: 8,
              zIndex: 1,
              color: "text.disabled",
              pointerEvents: "none",
            }}
          >
            {cornerHint}
          </Typography>
        ) : null}
        <Box
          ref={composerRef}
          component="div"
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline
          aria-label={placeholder}
          aria-disabled={disabled}
          data-placeholder={showsSuggestion && suggestion ? suggestion : placeholder}
          onFocus={() => setIsComposerFocused(true)}
          onBlur={() => setIsComposerFocused(false)}
          onInput={handleComposerInput}
          onCompositionStart={handleComposerCompositionStart}
          onCompositionEnd={handleComposerCompositionEnd}
          onPaste={handleComposerPaste}
          onKeyDown={handleKeyDown}
          onClick={handleComposerSelectionChange}
          onKeyUp={handleComposerSelectionChange}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          sx={{
            p: 1.5,
            minHeight,
            outline: isDragOver ? "2px solid" : "none",
            outlineColor: isDragOver ? "primary.main" : undefined,
            outlineOffset: isDragOver ? -2 : undefined,
            borderRadius: 1,
            typography: "body2",
            color: "text.primary",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflowY: "auto",
            opacity: disabled ? 0.6 : 1,
            cursor: disabled ? "not-allowed" : "text",
            pointerEvents: disabled ? "none" : "auto",
            "&:empty:before": {
              content: "attr(data-placeholder)",
              color: "text.disabled",
            },
            "& .composer-link": {
              color: "primary.main",
              textDecoration: "underline",
            },
            "& .composer-slash": {
              fontWeight: 600,
            },
            "& .composer-slash-skill": {
              color: "warning.main",
            },
            "& .composer-mention": {
              color: "success.main",
            },
          }}
        />
      </Box>
      <ComposerSuggestionMenu anchorEl={composerRef.current} menu={menu} />
    </>
  );
});
