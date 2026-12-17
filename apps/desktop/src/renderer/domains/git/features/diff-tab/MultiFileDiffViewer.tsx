import { Box } from "@mui/material";
import type { CodeViewDiffItem, CodeViewItem, SelectedLineRange } from "@pierre/diffs";
import type { CodeViewHandle } from "@pierre/diffs/react";
import { CodeView } from "@pierre/diffs/react";
import { editorPreference, updatePreference, useCodeTheme, useDisplayPreference } from "@renderer/domains/preferences";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { FindBar } from "@renderer/ui/common/FindBar";
import { getDiffCssVariablesForPalette } from "@renderer/ui/file/diffTheme";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LuChevronsDownUp,
  LuChevronsUpDown,
  LuDiff,
  LuFileText,
  LuSearch,
  LuStretchHorizontal,
  LuStretchVertical,
  LuWrapText,
} from "react-icons/lu";
import type { FileDiffEntry } from "../../state/diffSessionStore";
import { DiffFileHeader } from "./DiffFileHeader";
import { DiffToolbar, DiffToolbarButton } from "./DiffToolbar";
import { quoteDiffLines } from "./diffLineQuote";
import {
  createCodeViewItems,
  createFileMetaByPath,
  createInitialCollapsedKeys,
  getDiffTotals,
} from "./multiFileDiffState";
import { useDiffSearch } from "./useDiffSearch";

type MultiFileDiffViewerProps = {
  files: FileDiffEntry[];
  onOpenFile?: (filePath: string) => void;
  /** Lines were selected (null: none are); without it lines cannot be selected. */
  onSelectLines?: (quote: SideQuestionQuote | null) => void;
};

export type { FileDiffEntry };

type CustomHeaderItem = {
  id: string;
  fileDiff?: { name: string; type: string };
  file?: { name: string };
};

export function MultiFileDiffViewer({ files, onOpenFile, onSelectLines }: MultiFileDiffViewerProps) {
  const { t } = useTranslation();
  const { palette, themeName, mode } = useCodeTheme();
  const { fontSize: editorFontSize, wordWrap } = useDisplayPreference(editorPreference);
  const diffLineHeight = Math.round(editorFontSize * 1.5);

  const codeViewRef = useRef<CodeViewHandle<undefined>>(null);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => createInitialCollapsedKeys(files));
  // Inline by default; the toolbar switches to side by side for this view.
  const [isSplitView, setIsSplitView] = useState(false);
  const toggleDiffViewMode = () => setIsSplitView((split) => !split);
  const [changesOnly, setChangesOnly] = useState(true);
  const search = useDiffSearch(files, isSplitView, codeViewRef);

  const collapsedKeysRef = useRef(collapsedKeys);
  collapsedKeysRef.current = collapsedKeys;

  const onOpenFileRef = useRef(onOpenFile);
  onOpenFileRef.current = onOpenFile;
  const onSelectLinesRef = useRef(onSelectLines);
  onSelectLinesRef.current = onSelectLines;
  const canSelectLines = Boolean(onSelectLines);

  const allExpanded = collapsedKeys.size === 0;
  const allCollapsed = collapsedKeys.size === files.length;

  const totals = useMemo(() => getDiffTotals(files), [files]);
  const diffCssVars = useMemo(() => getDiffCssVariablesForPalette(palette, mode), [palette, mode]);

  const options = useMemo(
    () => ({
      theme: themeName,
      diffStyle: (isSplitView ? "split" : "unified") as "split" | "unified",
      expandUnchanged: !changesOnly,
      overflow: (wordWrap ? "wrap" : "scroll") as "wrap" | "scroll",
      enableLineSelection: canSelectLines,
      onLineSelectionEnd: (range: SelectedLineRange | null, context: { item: CodeViewItem }) =>
        onSelectLinesRef.current?.(
          range && context.item.type === "diff" ? quoteDiffLines(context.item.fileDiff, range) : null,
        ),
    }),
    [themeName, isSplitView, changesOnly, wordWrap, canSelectLines],
  );

  const initialItems: CodeViewDiffItem[] = useMemo(() => createCodeViewItems(files), [files]);

  useEffect(() => {
    const handle = codeViewRef.current;
    if (!handle) return;

    for (const filePath of files.map((file) => file.path)) {
      const item = handle.getItem(filePath);
      if (item && item.collapsed !== collapsedKeys.has(filePath)) {
        handle.updateItem({
          ...item,
          collapsed: collapsedKeys.has(filePath),
          version: (item.version ?? 0) + 1,
        });
      }
    }
  }, [collapsedKeys, files]);

  const handleToggleFile = useCallback((filePath: string) => {
    setCollapsedKeys((previousCollapsedKeys) => {
      const nextCollapsedKeys = new Set(previousCollapsedKeys);
      if (nextCollapsedKeys.has(filePath)) {
        nextCollapsedKeys.delete(filePath);
      } else {
        nextCollapsedKeys.add(filePath);
      }
      return nextCollapsedKeys;
    });
  }, []);

  const fileMetaByPath = useMemo(() => createFileMetaByPath(files), [files]);

  const renderCustomHeader = useCallback(
    (item: CustomHeaderItem) => {
      const filePath = item.id;
      const meta = fileMetaByPath.get(filePath);
      const fileName = item.fileDiff?.name ?? item.file?.name ?? filePath;

      return (
        <DiffFileHeader
          filePath={filePath}
          fileName={fileName}
          changeKind={meta?.changeKind}
          additions={meta?.additions ?? 0}
          deletions={meta?.deletions ?? 0}
          isCollapsed={collapsedKeysRef.current.has(filePath)}
          onToggle={handleToggleFile}
          onOpenFile={onOpenFileRef.current}
        />
      );
    },
    [fileMetaByPath, handleToggleFile],
  );

  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      <DiffToolbar fileCount={files.length} additions={totals.additions} deletions={totals.deletions}>
        <DiffToolbarButton
          label={t("files.diffToolbar.fold")}
          hint={allExpanded ? t("files.diffToolbar.allExpanded") : undefined}
          disabled={allCollapsed}
          onClick={() => setCollapsedKeys(new Set(files.map((file) => file.path)))}
        >
          <LuChevronsDownUp size={14} />
        </DiffToolbarButton>
        <DiffToolbarButton
          label={t("files.diffToolbar.unfold")}
          hint={allCollapsed ? t("files.diffToolbar.allCollapsed") : undefined}
          disabled={allExpanded}
          onClick={() => setCollapsedKeys(new Set())}
        >
          <LuChevronsUpDown size={14} />
        </DiffToolbarButton>
        <DiffToolbarButton
          label={t("files.diffToolbar.toggleChanges")}
          hint={t(changesOnly ? "files.diffToolbar.showAll" : "files.diffToolbar.showChanges")}
          onClick={() => setChangesOnly(!changesOnly)}
        >
          {changesOnly ? <LuFileText size={14} /> : <LuDiff size={14} />}
        </DiffToolbarButton>
        <DiffToolbarButton
          label={t("files.diffToolbar.toggleSideBySide")}
          hint={t(isSplitView ? "files.diffToolbar.inline" : "files.diffToolbar.sideBySide")}
          onClick={toggleDiffViewMode}
        >
          {isSplitView ? <LuStretchVertical size={14} /> : <LuStretchHorizontal size={14} />}
        </DiffToolbarButton>
        <DiffToolbarButton
          label={t("files.diffToolbar.toggleWrap")}
          hint={t(wordWrap ? "files.diffToolbar.noWrap" : "files.diffToolbar.wrap")}
          onClick={() => void updatePreference(editorPreference, { wordWrap: !wordWrap })}
        >
          <LuWrapText size={14} />
        </DiffToolbarButton>
        <DiffToolbarButton
          label={t("files.diffToolbar.toggleSearch")}
          hint={t("files.diffToolbar.find")}
          onClick={search.toggle}
        >
          <LuSearch size={14} />
        </DiffToolbarButton>
      </DiffToolbar>

      {search.isOpen && (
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
          <FindBar {...search.bar} />
        </Box>
      )}

      <Box sx={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
        {files.length > 0 && (
          <CodeView
            ref={codeViewRef}
            initialItems={initialItems}
            style={
              {
                position: "absolute",
                inset: 0,
                overflow: "auto",
                "--diffs-font-family": MONO_FONT_FAMILY,
                "--diffs-font-size": `${editorFontSize}px`,
                "--diffs-line-height": `${diffLineHeight}px`,
                ...diffCssVars,
              } as React.CSSProperties
            }
            options={options}
            renderCustomHeader={renderCustomHeader}
          />
        )}
      </Box>
    </Box>
  );
}
