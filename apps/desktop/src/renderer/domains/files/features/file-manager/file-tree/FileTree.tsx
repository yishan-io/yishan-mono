import { Box } from "@mui/material";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { FileTreeContext, type FileTreeContextValue } from "./FileTreeContext";
import { FileTreeRows } from "./FileTreeRows";
import { ROW_HEIGHT } from "./TreeRow";
import { collectAncestorDirectoryPaths } from "./treeRows";
import type { FileTreeGitChangeKind, FileTreeProps, VisibleRow } from "./types";
import { useFileTreeDragDrop } from "./useFileTreeDragDrop";
import { useFileTreeEditing } from "./useFileTreeEditing";
import { useFileTreeExternalPaste } from "./useFileTreeExternalPaste";
import { useFileTreeKeyboard } from "./useFileTreeKeyboard";
import { useFileTreeSelection } from "./useFileTreeSelection";
import { useLoadDirectory } from "./useLoadDirectory";
import { useVisibleFileTree } from "./useVisibleFileTree";

const EMPTY_IGNORED_PATHS: string[] = [];
const EMPTY_GIT_CHANGES_BY_PATH: Record<string, FileTreeGitChangeKind> = {};

/** A file tree with selection, inline rename, drag and drop and keyboard control. */
export function FileTree({
  files,
  gitChangesByPath,
  ignoredPaths = EMPTY_IGNORED_PATHS,
  expandedItems: expandedItemsOverride,
  worktreePath,
  selectionRequest,
  createEntryRequest,
  onSelectEntry,
  onOpenEntry,
  onExpandedItemsChange,
  onEnsurePathLoaded,
  onCreateEntry,
  onRenameEntry,
  onDeleteEntry,
  onCopyEntry,
  onCutEntry,
  onPasteEntries,
  canPasteEntries,
  onUndoLastEntryOperation,
  canUndoLastEntryOperation,
  onDropExternalEntries,
  onMoveEntries,
  onItemContextMenu,
}: FileTreeProps) {
  const gitChangesByPathResolved = gitChangesByPath ?? EMPTY_GIT_CHANGES_BY_PATH;
  const changedDirectories = useMemo(() => {
    const set = new Set<string>();
    for (const path of Object.keys(gitChangesByPathResolved)) {
      const parts = path.split("/");
      for (let i = 1; i < parts.length; i++) {
        set.add(parts.slice(0, i).join("/"));
      }
    }
    return set;
  }, [gitChangesByPathResolved]);
  const ignoredPathSet = useMemo(
    () => new Set(ignoredPaths.map((path) => path.replace(/\/+$/, "")).filter(Boolean)),
    [ignoredPaths],
  );

  const editing = useFileTreeEditing({ files, onCreateEntry, onRenameEntry });
  const { editingEntry, editingName, editingInputRef, didApplyInitialSelectionRef, startCreate } = editing;

  const { visibleRows, directoryPaths, expandedItems, setExpandedItems } = useVisibleFileTree({
    files,
    ignoredPathSet,
    editingEntry,
    expandedItemsOverride,
    onExpandedItemsChange,
  });

  const rowByPath = useMemo(() => {
    const map = new Map<string, { row: VisibleRow; index: number }>();
    for (let i = 0; i < visibleRows.length; i++) {
      const row = visibleRows[i];
      if (row) {
        map.set(row.path, { row, index: i });
      }
    }
    return map;
  }, [visibleRows]);

  const selection = useFileTreeSelection({
    rowByPath,
    selectionRequest,
    visibleRows,
    onEnsurePathLoaded,
    onSelectEntry,
    directoryPaths,
    setExpandedItems,
  });

  const { selectedPaths, focusedPath, clearToSingle, scrollRef, selectFirstTreeEntryOnFocus } = selection;
  const { loadingPaths, loadDirectory } = useLoadDirectory(onEnsurePathLoaded);
  const lastAppliedCreateRequestIdRef = useRef<number | null>(null);
  const expandedPathSet = useMemo(() => new Set(expandedItems), [expandedItems]);
  const virtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  const handleStartCreate = useCallback(
    (basePath: string, isDirectory: boolean) => {
      if (basePath) {
        setExpandedItems((currentItems) => [
          ...new Set([...currentItems, ...collectAncestorDirectoryPaths(basePath), basePath]),
        ]);
      }

      startCreate(basePath, isDirectory);
    },
    [setExpandedItems, startCreate],
  );

  const dragDrop = useFileTreeDragDrop({
    worktreePath,
    onDropExternalEntries,
    onMoveEntries,
    selectedPaths,
    rowByPath,
  });

  const { handleExternalPaste } = useFileTreeExternalPaste({
    focusedPath,
    directoryPaths,
    editingEntry,
    onDropExternalEntries,
  });

  useEffect(() => {
    if (!createEntryRequest) {
      return;
    }

    if (createEntryRequest.requestId === lastAppliedCreateRequestIdRef.current) {
      return;
    }

    handleStartCreate(createEntryRequest.basePath ?? "", createEntryRequest.kind === "folder");
    lastAppliedCreateRequestIdRef.current = createEntryRequest.requestId;
  }, [createEntryRequest, handleStartCreate]);

  useEffect(() => {
    if (!editingEntry?.path || !editingInputRef.current) {
      didApplyInitialSelectionRef.current = false;
      return;
    }

    if (didApplyInitialSelectionRef.current) {
      return;
    }

    const input = editingInputRef.current;
    const lastDotIndex = editingName.lastIndexOf(".");
    const selectionEnd = lastDotIndex > 0 ? lastDotIndex : editingName.length;
    input.focus();
    input.setSelectionRange(0, selectionEnd);
    didApplyInitialSelectionRef.current = true;
  }, [didApplyInitialSelectionRef, editingEntry, editingInputRef, editingName]);

  const { handleTreeKeyDown } = useFileTreeKeyboard({
    visibleRows,
    rowByPath,
    selectedEntryPath: focusedPath,
    selectedPaths,
    editingEntry,
    expandedItems,
    expandedPathSet,
    directoryPaths,
    canPasteEntries,
    canUndoLastEntryOperation,
    virtualizer,
    setSelectedEntryPath: clearToSingle,
    setExpandedItems,
    onOpenEntry,
    onCopyEntry,
    onCutEntry,
    onPasteEntries,
    onDeleteEntry,
    onUndoLastEntryOperation,
  });

  const expand = (path: string) => {
    loadDirectory(path);
    setExpandedItems((items) => [...new Set([...items, path])]);
  };
  const contextValue: FileTreeContextValue = {
    editing,
    selection,
    dragDrop,
    expandedPaths: expandedPathSet,
    ignoredPaths: ignoredPathSet,
    loadingPaths,
    gitChangesByPath: gitChangesByPathResolved,
    changedDirectories,
    isDraggable: Boolean(worktreePath),
    canRename: Boolean(onRenameEntry),
    expand,
    toggle: (path) => {
      if (!expandedPathSet.has(path)) loadDirectory(path);
      setExpandedItems((items) => (items.includes(path) ? items.filter((item) => item !== path) : [...items, path]));
    },
    openFile: (path) => onOpenEntry?.({ path, isDirectory: false }),
    openMenu: (request) => onItemContextMenu?.(request),
    startCreate: handleStartCreate,
  };

  return (
    <Box
      ref={scrollRef}
      data-testid="repo-file-tree-area"
      sx={{
        flex: 1,
        minHeight: 0,
        px: 1.5,
        py: 1,
        overflowY: "auto",
        overflowX: "auto",
        ...(dragDrop.dropTargetPath === "" && {
          outline: "1.5px dashed",
          outlineColor: "primary.main",
          outlineOffset: "-1.5px",
          borderRadius: 1,
        }),
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onItemContextMenu?.({
          mouseX: event.clientX,
          mouseY: event.clientY,
          basePath: "",
          targetPath: "",
          targetIsDirectory: false,
          startCreateFile: () => handleStartCreate("", false),
          startCreateFolder: () => handleStartCreate("", true),
        });
      }}
      onKeyDown={(event) => {
        void handleTreeKeyDown(event);
      }}
      onDragOver={dragDrop.handleExternalDragOver}
      onDragLeave={(event) => {
        const relatedTarget = event.relatedTarget as Node | null;
        if (!scrollRef.current?.contains(relatedTarget)) {
          dragDrop.clearDropTarget();
        }
      }}
      onDrop={(event) => {
        void dragDrop.handleExternalDrop(event, "", true);
      }}
      onPaste={(event) => {
        void handleExternalPaste(event);
      }}
      onFocus={selectFirstTreeEntryOnFocus}
      tabIndex={0}
    >
      <FileTreeContext.Provider value={contextValue}>
        <FileTreeRows rows={visibleRows} virtualizer={virtualizer} />
      </FileTreeContext.Provider>
    </Box>
  );
}
