import type { RefObject } from "react";
import { useCallback, useEffect, useState } from "react";
import { getTerminal } from "../../runtime/terminals";

type UseTerminalSearchStateInput = {
  tabId: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
};

const TERMINAL_SEARCH_OPTIONS = {
  caseSensitive: false,
  regex: false,
  wholeWord: false,
  incremental: true,
};

export function useTerminalSearchState({ tabId, searchInputRef }: UseTerminalSearchStateInput) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const clearTerminalSearchHighlights = useCallback((): void => {
    const searchAddon = getTerminal(tabId)?.screen.searchAddon;
    if (!searchAddon) {
      return;
    }
    searchAddon.clearDecorations();
    searchAddon.clearActiveDecoration();
  }, [tabId]);

  const runTerminalSearch = useCallback(
    (direction: "next" | "previous"): void => {
      const searchAddon = getTerminal(tabId)?.screen.searchAddon;
      const query = searchQuery.trim();
      if (!searchAddon || query.length === 0) {
        return;
      }
      if (direction === "next") {
        searchAddon.findNext(query, TERMINAL_SEARCH_OPTIONS);
        return;
      }
      searchAddon.findPrevious(query, TERMINAL_SEARCH_OPTIONS);
    },
    [tabId, searchQuery],
  );

  const closeSearchPanel = useCallback((): void => {
    setIsSearchOpen(false);
    setSearchQuery("");
    clearTerminalSearchHighlights();
    getTerminal(tabId)?.screen.xterm.focus();
  }, [clearTerminalSearchHighlights, tabId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const activeElement = document.activeElement;
      const terminalInput = getTerminal(tabId)?.screen.xterm.textarea ?? null;
      const isSearchInputFocused = activeElement === searchInputRef.current;
      const isTerminalFocused = activeElement === terminalInput;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        if (!isTerminalFocused && !isSearchInputFocused) {
          return;
        }
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [searchInputRef, tabId]);

  useEffect(() => {
    if (!isSearchOpen) {
      return;
    }
    const query = searchQuery.trim();
    if (query.length === 0) {
      clearTerminalSearchHighlights();
      return;
    }
    getTerminal(tabId)?.screen.searchAddon?.findNext(query, TERMINAL_SEARCH_OPTIONS);
  }, [clearTerminalSearchHighlights, isSearchOpen, tabId, searchQuery]);

  return {
    isSearchOpen,
    searchQuery,
    setSearchQuery,
    runTerminalSearch,
    closeSearchPanel,
  };
}
