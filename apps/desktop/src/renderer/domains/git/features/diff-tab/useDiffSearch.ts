import type { CodeViewHandle } from "@pierre/diffs/react";
import { type RefObject, useEffect, useMemo, useState } from "react";
import type { FileDiffEntry } from "../../state/diffSessionStore";
import { findDiffMatches } from "./diffSearch";

/** Find in a diff: the query, its matches, and scrolling to the current one. */
export function useDiffSearch(
  files: FileDiffEntry[],
  isSplitView: boolean,
  codeViewRef: RefObject<CodeViewHandle<undefined> | null>,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const matches = useMemo(() => {
    const searchFiles = files.map(({ path, oldContent, newContent }) => ({ fileId: path, oldContent, newContent }));
    return findDiffMatches(searchFiles, query, false, isSplitView);
  }, [files, query, isSplitView]);
  const currentMatch = matches[index];

  useEffect(() => {
    const handle = codeViewRef.current;
    if (!handle || !currentMatch) return;

    const { fileId, visualLineNumber, side } = currentMatch;
    handle.scrollTo({ type: "line", id: fileId, lineNumber: visualLineNumber, side, align: "center" });
    handle.setSelectedLines({ id: fileId, range: { start: visualLineNumber, side, end: visualLineNumber } });
  }, [codeViewRef, currentMatch]);

  useEffect(() => {
    const handleKeyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "f") {
        event.preventDefault();
        setIsOpen(true);
      }
      if (event.key === "Escape" && isOpen) {
        setIsOpen(false);
        setQuery("");
      }
    };

    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [isOpen]);

  return {
    isOpen,
    toggle: () => setIsOpen((previous) => !previous),
    /** Props of the find bar. */
    bar: {
      query,
      matches: { count: matches.length, index },
      onQueryChange: (value: string) => {
        setQuery(value);
        setIndex(0);
      },
      onNext: () => setIndex((previous) => (previous >= matches.length - 1 ? 0 : previous + 1)),
      onPrevious: () => setIndex((previous) => (previous <= 0 ? matches.length - 1 : previous - 1)),
      onClose: () => {
        setIsOpen(false);
        setQuery("");
        codeViewRef.current?.clearSelectedLines();
      },
    },
  };
}
