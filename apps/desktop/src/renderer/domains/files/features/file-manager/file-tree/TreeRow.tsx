import { Box, CircularProgress, TextField } from "@mui/material";
import { getFileIcon } from "@renderer/ui/file/fileIcons";
import type { MouseEvent } from "react";
import { MdOutlineKeyboardArrowRight } from "react-icons/md";
import { useFileTreeContext } from "./FileTreeContext";
import type { FileTreeGitChangeKind, VisibleRow } from "./types";

export const ROW_HEIGHT = 28;
const INDENT_SIZE = 2;

const GIT_COLORS: Record<FileTreeGitChangeKind, string> = {
  added: "success.main",
  renamed: "info.main",
  modified: "warning.main",
  deleted: "warning.main",
};

type Props = { row: VisibleRow };

/** One row of the file tree. */
export function TreeRow({ row }: Props) {
  const { editing } = useFileTreeContext();

  return editing.editingEntry?.path === row.path ? <EditRow row={row} /> : <EntryRow row={row} />;
}

function EditRow({ row }: Props) {
  const { editing } = useFileTreeContext();

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        height: ROW_HEIGHT,
        pl: row.depth * INDENT_SIZE + 0.5,
        pr: 1,
        borderRadius: 1,
        bgcolor: "action.hover",
      }}
    >
      <Box sx={{ width: 16, flexShrink: 0 }} />
      <Box
        component="img"
        src={getFileIcon(editing.editingName || row.path, row.isDirectory)}
        alt=""
        sx={{ width: 16, height: 16, flexShrink: 0, ml: 0.25 }}
      />
      <TextField
        autoFocus
        inputRef={editing.editingInputRef}
        value={editing.editingName}
        variant="standard"
        autoComplete="off"
        spellCheck={false}
        slotProps={{
          htmlInput: {
            autoCorrect: "off",
            autoCapitalize: "none",
            "data-gramm": "false",
          },
        }}
        onChange={(event) => editing.setEditingName(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          editing.handleRenameInputKeyDown(event);
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onBlur={editing.handleRenameInputBlur}
        sx={{
          minWidth: 100,
          ml: 0.75,
          "& .MuiInputBase-input": {
            py: 0,
            typography: "body2",
          },
        }}
      />
    </Box>
  );
}

function EntryRow({ row }: Props) {
  const tree = useFileTreeContext();
  const { selection, dragDrop } = tree;
  const isExpanded = tree.expandedPaths.has(row.path);
  const isSelected = selection.focusedPath === row.path || selection.selectedPaths.has(row.path);
  const isLoading = tree.loadingPaths.has(row.path);
  const isIgnored = tree.ignoredPaths.has(row.path);
  const isDropTarget = row.isDirectory && row.path === dragDrop.dropTargetPath;
  const gitChangeKind = tree.gitChangesByPath[row.path];
  const isChangedDirectory = row.isDirectory && tree.changedDirectories.has(row.path);
  const gitColor = gitChangeKind ? GIT_COLORS[gitChangeKind] : isChangedDirectory ? "warning.main" : undefined;

  const handleContextMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const basePath = row.isDirectory ? row.path : row.path.split("/").slice(0, -1).join("/");
    const request = {
      mouseX: event.clientX,
      mouseY: event.clientY,
      basePath,
      targetPath: row.path,
      targetIsDirectory: row.isDirectory,
      startCreateFile: () => tree.startCreate(basePath, false),
      startCreateFolder: () => tree.startCreate(basePath, true),
    };
    if (selection.selectedPaths.size > 1 && selection.selectedPaths.has(row.path)) {
      tree.openMenu({ ...request, selectedPaths: [...selection.selectedPaths] });
      return;
    }

    selection.handleRowClick(row.path, row, { meta: false });
    tree.openMenu({
      ...request,
      startRename: tree.canRename ? () => tree.editing.startRename(row.path, basePath) : undefined,
    });
  };

  return (
    <Box
      data-path={row.path}
      data-testid={`tree-row-${row.path}`}
      draggable={tree.isDraggable}
      onDragStart={(event) => dragDrop.handleRowDragStart(event, row)}
      onClick={(event) => {
        event.stopPropagation();
        const modifiers = { meta: event.metaKey || event.ctrlKey };
        selection.handleRowClick(row.path, row, modifiers);
        if (row.isDirectory && !modifiers.meta) {
          tree.toggle(row.path);
        }
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (row.isDirectory) {
          tree.expand(row.path);
        } else {
          tree.openFile(row.path);
        }
      }}
      onContextMenu={handleContextMenu}
      onDragOver={dragDrop.handleExternalDragOver}
      onDragEnter={(event) => dragDrop.handleRowDragEnter(event, row.path, row.isDirectory)}
      onDrop={(event) => void dragDrop.handleExternalDrop(event, row.path, row.isDirectory)}
      sx={{
        display: "flex",
        alignItems: "center",
        height: ROW_HEIGHT,
        pl: row.depth * INDENT_SIZE + 0.5,
        pr: 1,
        borderRadius: 1,
        cursor: "pointer",
        userSelect: "none",
        WebkitUserSelect: "none",
        bgcolor: isDropTarget ? "action.focus" : isSelected ? "action.selected" : "transparent",
        outline: isDropTarget ? "1.5px dashed" : "none",
        outlineColor: isDropTarget ? "primary.main" : undefined,
        outlineOffset: isDropTarget ? "-1.5px" : undefined,
        "&:hover": {
          bgcolor: isDropTarget ? "action.focus" : isSelected ? "action.selected" : "action.hover",
        },
      }}
    >
      {row.isDirectory ? (
        <Box
          sx={{
            width: 16,
            height: ROW_HEIGHT,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: !isLoading && isExpanded ? "rotate(90deg)" : "rotate(0deg)",
            color: "text.secondary",
            "& svg": { display: "block" },
          }}
        >
          {isLoading ? <CircularProgress size={12} color="inherit" /> : <MdOutlineKeyboardArrowRight size={16} />}
        </Box>
      ) : (
        <Box sx={{ width: 16, flexShrink: 0 }} />
      )}
      <Box
        component="img"
        src={getFileIcon(row.path, row.isDirectory, isExpanded)}
        alt=""
        sx={{ width: 16, height: 16, flexShrink: 0, ml: 0.25 }}
      />
      <Box
        component="span"
        data-ignored={isIgnored ? "true" : "false"}
        data-git-change-kind={gitChangeKind ?? "none"}
        sx={{
          ml: 0.75,
          typography: "body2",
          color: isIgnored ? "text.disabled" : (gitColor ?? "text.primary"),
          fontWeight: gitColor ? 500 : 400,
          whiteSpace: "nowrap",
        }}
      >
        {row.name}
      </Box>
    </Box>
  );
}
