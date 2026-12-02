import { Box, Dialog, DialogContent, InputAdornment, TextField, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { FileResult } from "@renderer/ui/file/FileResult";
import type { FileSearchResult } from "@shared/contracts/generated/daemon";
import { type KeyboardEvent as ReactKeyboardEvent, useRef } from "react";
import { BiSearch } from "react-icons/bi";

type FileQuickOpenDialogProps = {
  open: boolean;
  query: string;
  selectedResultIndex: number;
  results: FileSearchResult[];
  placeholder: string;
  emptyText: string;
  onClose: () => void;
  onQueryChange: (nextQuery: string) => void;
  onInputKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onSelectResultIndex: (index: number) => void;
  onOpenResult: (path: string, index: number) => void;
};

/**
 * Renders the workspace quick-open dialog with fuzzy file results and highlighted path segments.
 */
export function FileQuickOpenDialog({
  open,
  query,
  selectedResultIndex,
  results,
  placeholder,
  emptyText,
  onClose,
  onQueryChange,
  onInputKeyDown,
  onSelectResultIndex,
  onOpenResult,
}: FileQuickOpenDialogProps) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hasQuery = query.trim().length > 0;
  const hasResults = results.length > 0;
  useDialogRegistration(open);

  return (
    <Dialog
      open={open}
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
              onKeyDown: onInputKeyDown,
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
            onQueryChange(event.target.value);
          }}
        />
        {!hasQuery ? null : !hasResults ? (
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mt: 1,
              px: 1,
              py: 1.5,
            }}
          >
            {emptyText}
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
                  onMouseEnter={() => onSelectResultIndex(index)}
                  onClick={() => {
                    onOpenResult(result.path, index);
                  }}
                  sx={{
                    width: "100%",
                    textAlign: "left",
                    color: "text.primary",
                    px: 1,
                    py: 0.5,
                    border: 0,
                    cursor: "pointer",
                    bgcolor: selectedResultIndex === index ? "action.hover" : "transparent",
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
