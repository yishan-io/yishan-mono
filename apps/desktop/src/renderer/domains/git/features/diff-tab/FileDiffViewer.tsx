import { Box, IconButton, Tooltip } from "@mui/material";
import type { SelectedLineRange } from "@pierre/diffs";
import { parseDiffFromFile } from "@pierre/diffs";
import { FileDiff } from "@pierre/diffs/react";
import { editorPreference, updatePreference, useCodeTheme, useDisplayPreference } from "@renderer/domains/preferences";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { FindBar } from "@renderer/ui/common/FindBar";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { getDiffCssVariablesForPalette } from "@renderer/ui/file/diffTheme";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LuDiff,
  LuExternalLink,
  LuFileText,
  LuSearch,
  LuStretchHorizontal,
  LuStretchVertical,
  LuWrapText,
} from "react-icons/lu";
import { isBinaryPath } from "./binaryExtensions";
import { quoteDiffLines } from "./diffLineQuote";
import { findDiffMatches } from "./diffSearch";

type FileDiffViewerProps = {
  filePath: string;
  oldContent: string;
  newContent: string;
  onOpenFile?: (filePath: string) => void;
  /** Lines were selected (null: none are); without it lines cannot be selected. */
  onSelectLines?: (quote: SideQuestionQuote | null) => void;
};

export function FileDiffViewer({ filePath, oldContent, newContent, onOpenFile, onSelectLines }: FileDiffViewerProps) {
  const { t } = useTranslation();
  const { palette, themeName, mode } = useCodeTheme();
  const { fontSize: editorFontSize, wordWrap } = useDisplayPreference(editorPreference);
  const diffLineHeight = Math.round(editorFontSize * 1.5);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // Inline by default; the toolbar switches to side by side for this view.
  const [isSplitView, setIsSplitView] = useState(false);
  const toggleDiffViewMode = () => setIsSplitView((split) => !split);
  const [changesOnly, setChangesOnly] = useState(true);

  const [searchActive, setSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  // The diff's selection is controlled: it shows the lines the user selected, else the search match.
  const [pickedLines, setPickedLines] = useState<SelectedLineRange | null>(null);

  const handleToggleChangesOnly = useCallback(() => {
    setChangesOnly((prev) => !prev);
  }, []);

  const fileDiff = useMemo(
    () => parseDiffFromFile({ name: filePath, contents: oldContent }, { name: filePath, contents: newContent }),
    [filePath, oldContent, newContent],
  );

  const diffCssVars = useMemo(() => getDiffCssVariablesForPalette(palette, mode), [palette, mode]);

  const searchFiles = useMemo(() => [{ oldContent, newContent, fileId: filePath }], [oldContent, newContent, filePath]);

  const searchMatches = useMemo(
    () => findDiffMatches(searchFiles, searchQuery, false, isSplitView),
    [searchFiles, searchQuery, isSplitView],
  );

  const matchedLines: SelectedLineRange | null = useMemo(() => {
    const match = searchMatches[currentMatchIndex];
    if (!match) return null;
    return {
      start: match.visualLineNumber,
      side: match.side,
      end: match.visualLineNumber,
    };
  }, [searchMatches, currentMatchIndex]);

  useEffect(() => {
    const match = searchMatches[currentMatchIndex];
    if (!match) return;

    const container = scrollContainerRef.current;
    if (!container) return;

    // Scroll is approximate: assumes non-wrapped lines. Under word wrap the
    // per-line y-offset is larger, so the view lands short of the match;
    // Pierre's selection highlight still marks it visibly.
    const scrollTop = Math.max(0, (match.visualLineNumber - 1) * diffLineHeight - container.clientHeight / 2);
    container.scrollTop = scrollTop;
  }, [searchMatches, currentMatchIndex, diffLineHeight]);

  useEffect(() => {
    const handleKeyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "f") {
        event.preventDefault();
        setSearchActive(true);
      }
      if (event.key === "Escape" && searchActive) {
        setSearchActive(false);
        setSearchQuery("");
      }
    };

    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [searchActive]);

  const handleSearchClose = useCallback(() => {
    setSearchActive(false);
    setSearchQuery("");
  }, []);

  const handleSearchPrevious = useCallback(() => {
    setPickedLines(null);
    setCurrentMatchIndex((prev) => (prev <= 0 ? searchMatches.length - 1 : prev - 1));
  }, [searchMatches.length]);

  const handleSearchNext = useCallback(() => {
    setPickedLines(null);
    setCurrentMatchIndex((prev) => (prev >= searchMatches.length - 1 ? 0 : prev + 1));
  }, [searchMatches.length]);

  const handleSearchQueryChange = useCallback((value: string) => {
    setPickedLines(null);
    setSearchQuery(value);
    setCurrentMatchIndex(0);
  }, []);

  if (isBinaryPath(filePath)) {
    return (
      <Box sx={{ p: 2 }}>
        <Box sx={{ color: "text.secondary", fontSize: 13 }}>{t("files.diffToolbar.binary", { path: filePath })}</Box>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      <Box
        sx={{
          minHeight: 34,
          px: 1.5,
          borderBottom: 1,
          borderColor: "divider",
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: ICON_BUTTON_GAP,
          bgcolor: (muiTheme) =>
            muiTheme.palette.mode === "dark" ? "background.default" : muiTheme.palette.background.paper,
        }}
      >
        <Tooltip title={changesOnly ? t("files.diffToolbar.showFile") : t("files.diffToolbar.showChanges")}>
          <IconButton onClick={handleToggleChangesOnly}>
            {changesOnly ? <LuFileText size={14} /> : <LuDiff size={14} />}
          </IconButton>
        </Tooltip>
        <Tooltip title={isSplitView ? t("files.diffToolbar.inline") : t("files.diffToolbar.sideBySide")}>
          <IconButton onClick={toggleDiffViewMode} sx={{ ml: 0.5 }}>
            {isSplitView ? <LuStretchVertical size={14} /> : <LuStretchHorizontal size={14} />}
          </IconButton>
        </Tooltip>
        <Tooltip title={wordWrap ? t("files.diffToolbar.noWrap") : t("files.diffToolbar.wrap")}>
          <IconButton onClick={() => void updatePreference(editorPreference, { wordWrap: !wordWrap })} sx={{ ml: 0.5 }}>
            <LuWrapText size={14} />
          </IconButton>
        </Tooltip>
        <Tooltip title={t("files.diffToolbar.find")}>
          <IconButton onClick={() => setSearchActive((prev) => !prev)} sx={{ ml: 0.5 }}>
            <LuSearch size={14} />
          </IconButton>
        </Tooltip>
        {onOpenFile && (
          <Tooltip title={t("files.diffToolbar.openFile")}>
            <IconButton onClick={() => onOpenFile(filePath)} sx={{ ml: 0.5 }}>
              <LuExternalLink size={14} />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {searchActive && (
        <Box
          sx={{
            display: "flex",
            justifyContent: "flex-end",
            p: 0.5,
            borderBottom: 1,
            borderColor: "divider",
            flexShrink: 0,
          }}
        >
          <FindBar
            query={searchQuery}
            matches={{ count: searchMatches.length, index: currentMatchIndex }}
            onQueryChange={handleSearchQueryChange}
            onNext={handleSearchNext}
            onPrevious={handleSearchPrevious}
            onClose={handleSearchClose}
          />
        </Box>
      )}

      <Box ref={scrollContainerRef} sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <FileDiff
          fileDiff={fileDiff}
          selectedLines={pickedLines ?? matchedLines}
          style={
            {
              minHeight: "100%",
              "--diffs-font-family": MONO_FONT_FAMILY,
              "--diffs-font-size": `${editorFontSize}px`,
              "--diffs-line-height": `${diffLineHeight}px`,
              ...diffCssVars,
            } as React.CSSProperties
          }
          options={{
            theme: themeName,
            diffStyle: isSplitView ? "split" : "unified",
            expandUnchanged: !changesOnly,
            overflow: wordWrap ? "wrap" : "scroll",
            disableFileHeader: false,
            enableLineSelection: Boolean(onSelectLines),
            onLineSelectionEnd: (range) => {
              setPickedLines(range);
              onSelectLines?.(range ? quoteDiffLines(fileDiff, range) : null);
            },
          }}
        />
      </Box>
    </Box>
  );
}
