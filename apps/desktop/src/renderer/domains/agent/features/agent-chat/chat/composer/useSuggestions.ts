import type { FileSearchResult } from "@yishan-io/core/daemon/generated";
import type { KeyboardEvent, RefObject } from "react";
import { useCallback, useEffect, useState } from "react";
import { focusComposer, getComposerText, setComposerCaretOffset, setComposerContent } from "./composerDom";
import { type SlashCommand, type SuggestionToken, findSuggestionToken } from "./composerText";
import { useFileMentions } from "./useFileMentions";

/** What the menu offers: commands for a slash token; subagents and files for a mention. */
export type Suggestion = SlashCommand | FileSearchResult;

type Input = {
  composerRef: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  slashCommands: SlashCommand[];
  mentionWorkspaceId?: string;
  mentionSubagents: SlashCommand[];
  onChange?: (value: string) => void;
  onMentionFile?: (path: string, isDirectory: boolean) => void;
};

/** Suggests slash commands and files for the token under the caret. */
export function useSuggestions({
  composerRef,
  disabled,
  slashCommands,
  mentionWorkspaceId,
  mentionSubagents,
  onChange,
  onMentionFile,
}: Input) {
  const [{ token, selectedIndex }, setState] = useState<{ token: SuggestionToken | null; selectedIndex: number }>({
    token: null,
    selectedIndex: 0,
  });
  const mentions = useFileMentions(mentionWorkspaceId, token?.trigger === "@" ? token.query : "");
  const suggestions = getSuggestions(token, slashCommands, mentionSubagents, mentions.files);
  const hasCommands = slashCommands.length > 0;
  const hasMentions = Boolean(mentionWorkspaceId && onMentionFile) || mentionSubagents.length > 0;

  const close = useCallback(() => setState({ token: null, selectedIndex: 0 }), []);

  useEffect(() => {
    if (disabled) close();
  }, [close, disabled]);

  /** Opens, updates or closes the menu for where the caret is. */
  const sync = useCallback(
    (value: string, caretOffset: number) => {
      const found = disabled ? null : findSuggestionToken(value, caretOffset);
      const token = found && (found.trigger === "/" ? hasCommands : hasMentions) ? found : null;
      setState((current) => {
        const isSameQuery = token?.trigger === current.token?.trigger && token?.query === current.token?.query;
        return { token, selectedIndex: isSameQuery ? current.selectedIndex : 0 };
      });
    },
    [disabled, hasCommands, hasMentions],
  );

  const select = (suggestion: Suggestion) => {
    const editable = composerRef.current;
    if (!editable || !token) return;
    const isFile = "path" in suggestion;
    const value = getComposerText(editable);
    // A file becomes an attachment, so its token is removed; a command or subagent completes its token.
    const inserted = isFile ? "" : `${suggestion.title} `;
    const nextValue = value.slice(0, token.start) + inserted + value.slice(token.end);
    setComposerContent(editable, nextValue, slashCommands);
    setComposerCaretOffset(editable, token.start + inserted.length);
    focusComposer(editable);
    onChange?.(nextValue);
    close();
    if (isFile) onMentionFile?.(suggestion.path, suggestion.isDirectory ?? false);
  };

  /** Handles a key for the open menu. Returns whether the key is used up. */
  const handleKeyDown = (event: KeyboardEvent): boolean => {
    if (!token) return false;

    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return true;
    }

    const count = suggestions.length;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step !== 0 && count > 0) {
      event.preventDefault();
      setState({ token, selectedIndex: (selectedIndex + step + count) % count });
      return true;
    }

    if ((event.key !== "Enter" && event.key !== "Tab") || event.shiftKey || event.nativeEvent.isComposing) {
      return false;
    }

    const selected = suggestions[selectedIndex];
    if (selected) select(selected);
    if (selected || mentions.isSearching || mentions.hasError) {
      // While files load or could not be loaded, Enter must not send the half-typed mention.
      event.preventDefault();
      return true;
    }
    close();
    return false;
  };

  return { token, suggestions, selectedIndex, mentions, sync, close, select, handleKeyDown };
}

function getSuggestions(
  token: SuggestionToken | null,
  slashCommands: SlashCommand[],
  subagents: SlashCommand[],
  files: FileSearchResult[],
): Suggestion[] {
  const matches = (command: SlashCommand) => command.title.toLowerCase().includes(token?.query ?? "");
  if (token?.trigger !== "/") return [...subagents.filter(matches), ...files];
  return slashCommands.filter(matches);
}
