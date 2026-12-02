import { Box, Dialog, DialogContent, InputAdornment, TextField, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { useWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { FileResult } from "@renderer/ui/file/FileResult";
import { type KeyboardEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BiSearch } from "react-icons/bi";
import { openWorkspaceFile } from "../../fileSessionFlows";
import { fileTreeStore } from "../../state/fileTreeStore";
import { useFileSearch } from "./useFileSearch";

type Props = { onClose: () => void };

/** Finds a workspace file by name and opens it. */
export function QuickOpenDialog({ onClose }: Props) {
  const { t } = useTranslation();
  const workspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const worktreePath = useWorkspace(workspaceId)?.localPath;
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const results = useFileSearch(workspaceId, query);
  const selectedIndex = Math.max(0, Math.min(highlightIndex, results.length - 1));
  const placeholder = t("files.search.placeholder");
  useDialogRegistration(true);

  const open = (path: string) => {
    onClose();
    if (!workspaceId) return;
    const tree = fileTreeStore.getState();
    if (path.endsWith("/")) {
      const directoryPath = path.replace(/\/+$/, "");
      const expanded = tree.expandedFileTreeItemsByWorkspaceId[workspaceId] ?? [];
      if (!expanded.includes(directoryPath)) {
        tree.setExpandedFileTreeItems(workspaceId, [...expanded, directoryPath]);
      }
      tree.setSelectedEntryPath(directoryPath);
      return;
    }
    if (!worktreePath) return;
    openWorkspaceFile({ workspaceId, path, preview: true });
    tree.setSelectedEntryPath(path);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const selected = results[selectedIndex];
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlightIndex(Math.min(selectedIndex + 1, results.length - 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        setHighlightIndex(Math.max(selectedIndex - 1, 0));
        return;
      case "Enter":
        event.preventDefault();
        if (selected) open(selected.path);
        return;
      case "Escape":
        event.preventDefault();
        onClose();
        return;
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      sx={{
        "& .MuiDialog-container": {
          alignItems: "flex-start",
        },
      }}
      slotProps={{
        paper: {
          "data-testid": "file-quick-open-dialog-paper",
          style: {
            marginTop: "48px",
            width: "500px",
            maxWidth: "calc(100% - 64px)",
            maxHeight: "calc(100% - 96px)",
          },
        } as Record<string, unknown>,
        transition: {
          onEntered: () => {
            searchInputRef.current?.focus();
          },
        },
      }}
    >
      <DialogContent sx={{ px: 1, py: 0.5 }}>
        <TextField
          autoFocus
          inputRef={searchInputRef}
          fullWidth
          value={query}
          placeholder={placeholder}
          sx={{
            "& .MuiOutlinedInput-root": {
              px: 0,
            },
            "& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline": {
              border: "none",
            },
            "& .MuiInputAdornment-root": {
              marginRight: 0,
            },
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <BiSearch size={14} />
                </InputAdornment>
              ),
            },
            htmlInput: {
              "aria-label": placeholder,
              onKeyDown: handleKeyDown,
              style: {
                fontSize: "14px",
                paddingLeft: "4px",
                paddingRight: 0,
                paddingTop: "8px",
                paddingBottom: "8px",
              },
            },
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setHighlightIndex(0);
          }}
        />
        {!query.trim() ? null : results.length === 0 ? (
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1,
              px: 1,
              py: 1.5,
            }}
          >
            {t("files.search.empty")}
          </Typography>
        ) : (
          <Box
            data-testid="file-quick-open-results"
            sx={{
              mt: 1,
              maxHeight: 360,
              overflowY: "auto",
              bgcolor: "background.paper",
            }}
          >
            {results.map((result, index) => {
              return (
                <Box
                  key={result.path}
                  component="button"
                  type="button"
                  aria-label={result.path}
                  onMouseEnter={() => setHighlightIndex(index)}
                  onClick={() => open(result.path)}
                  sx={{
                    width: "100%",
                    textAlign: "left",
                    color: "text.primary",
                    px: 1,
                    py: 0.5,
                    border: 0,
                    cursor: "pointer",
                    bgcolor: selectedIndex === index ? "action.hover" : "transparent",
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    minHeight: 40,
                  }}
                >
                  <FileResult
                    path={result.path}
                    isDirectory={result.path.endsWith("/")}
                    highlightedIndexes={result.highlightedPathIndexes}
                  />
                </Box>
              );
            })}
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
}
