"use dom";

import "@/views/diff/diffPolicy";

import { Virtualizer, getFiletypeFromFileName, parseDiffFromFile } from "@pierre/diffs";
import { FileDiff, VirtualizerContext } from "@pierre/diffs/react";
import type { DOMProps } from "expo/dom";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";

import { countChangedLines, unchangedLinesText } from "@/changes/fileDiff";
import { type DiffThemeMode, diffStyle, diffThemeName, pageCss } from "@/views/diff/diffTheme";

/** A longer file shows as plain text first and gets its colors right after, so that it can be read sooner. */
const PLAIN_FIRST_LINES = 500;
/** More lines than any file has: colors are never left out because of the length. */
const ANY_LENGTH = Number.MAX_SAFE_INTEGER;

type Props = {
  path: string;
  oldContent: string;
  newContent: string;
  mode: DiffThemeMode;
  /** "{lines}" stands for the number of unchanged lines left out between two changes. */
  unchangedLabel: string;
  noNewlineLabel: string;
  onShown: (path: string, additions: number, deletions: number) => Promise<void>;
  dom?: DOMProps;
};

/** One file's diff, drawn in a web view by the component the desktop uses. */
export default function DiffDocument(props: Props) {
  const { path, mode } = props;
  const [readyPath, setReadyPath] = useState<string | null>(null);

  // Between two files the page is empty for a moment, which ends any scrolling. A diff that mounts while the page
  // still has the last file's scroll position can take itself for out of view, and then stays blank.
  useEffect(() => afterTwoFrames(() => setReadyPath(path)), [path]);

  return (
    <>
      <style>{pageCss(mode)}</style>
      {readyPath === path ? <DiffOfFile key={path} {...props} /> : null}
    </>
  );
}

/** Mounted anew for each file: a virtualizer kept from a scrolled file would take the next one for out of view. */
function DiffOfFile({ path, oldContent, newContent, mode, onShown, ...labels }: Props) {
  const { unchangedLabel, noNewlineLabel } = labels;
  const [virtualizer] = useState(() => new Virtualizer());
  const fileDiff = useMemo(() => {
    // The component cannot tell the language from a name with non-ASCII letters: its patch holds that name in quotes.
    const newFile = { name: path, contents: newContent, lang: getFiletypeFromFileName(path) };
    return parseDiffFromFile({ name: path, contents: oldContent }, newFile);
  }, [path, oldContent, newContent]);
  const isLong = Math.max(fileDiff.additionLines.length, fileDiff.deletionLines.length) > PLAIN_FIRST_LINES;
  const [shownDiff, setShownDiff] = useState<typeof fileDiff | null>(null);
  const hasColors = !isLong || shownDiff === fileDiff;

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    // The page itself scrolls, not an element in it: the sheet's swipe to close works only with the former.
    virtualizer.setup(document);
    return () => virtualizer.cleanUp();
  }, [virtualizer]);

  const options = useMemo(
    () => ({
      theme: diffThemeName(mode),
      diffStyle: "unified" as const,
      overflow: "wrap" as const,
      disableFileHeader: true,
      // The JavaScript engine needs over a second for the first TypeScript file.
      preferredHighlighter: "shiki-wasm" as const,
      tokenizeMaxLength: hasColors ? ANY_LENGTH : 0,
      onPostRender: (node: HTMLElement) => {
        const root = node.shadowRoot;
        if (!root?.querySelector("[data-line]")) return;
        translate(root, unchangedLabel, noNewlineLabel);
        // Two frames: the rows are on the screen before the highlighter takes the thread.
        afterTwoFrames(() => setShownDiff(fileDiff));
      },
    }),
    [mode, hasColors, unchangedLabel, noNewlineLabel, fileDiff],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: onShown is a new function with every message from the app
  useEffect(() => {
    if (shownDiff !== fileDiff) return;
    const { additions, deletions } = countChangedLines(fileDiff.hunks);
    // fire-and-forget: the app only hides its spinner.
    void onShown(path, additions, deletions);
  }, [shownDiff, fileDiff, path]);

  return (
    <VirtualizerContext.Provider value={virtualizer}>
      <FileDiff fileDiff={fileDiff} style={diffStyle(mode)} options={options} />
    </VirtualizerContext.Provider>
  );
}

/** Runs the callback once the current state is on the screen; the returned function cancels it. */
function afterTwoFrames(callback: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(callback);
  });
  return () => cancelAnimationFrame(frame);
}

/** Puts the diff component's own English texts into the app's language. */
function translate(root: ShadowRoot, unchangedLabel: string, noNewlineLabel: string): void {
  for (const element of root.querySelectorAll("[data-unmodified-lines]")) {
    element.textContent = unchangedLinesText(element.textContent ?? "", unchangedLabel);
  }
  for (const element of root.querySelectorAll("[data-no-newline] span")) element.textContent = noNewlineLabel;
}
