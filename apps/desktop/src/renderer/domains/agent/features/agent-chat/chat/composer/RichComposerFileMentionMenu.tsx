import { Box, Button, Typography } from "@mui/material";
import { SuggestionMenu } from "@renderer/ui/agent/SuggestionMenu";
import { FileResult } from "@renderer/ui/file/FileResult";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { FileMentionResult } from "./richComposerTypes";

const FILE_MENTION_MENU_WIDTH_PX = 480;
const FILE_MENTION_MENU_MAX_HEIGHT_PX = 280;

type RichComposerFileMentionMenuProps = {
  anchorEl: HTMLElement | null;
  open: boolean;
  results: FileMentionResult[];
  isSearching: boolean;
  hasSearchError: boolean;
  selectedResultIndex: number;
  onClose: () => void;
  onSelect: (result: FileMentionResult) => void;
};

/** Dropdown menu for @ file mention suggestions in the rich composer. */
export function RichComposerFileMentionMenu({
  anchorEl,
  open,
  results,
  isSearching,
  hasSearchError,
  selectedResultIndex,
  onClose,
  onSelect,
}: RichComposerFileMentionMenuProps) {
  const { t } = useTranslation();
  const selectedResultRef = useRef<HTMLButtonElement | null>(null);

  const emptyStateText = isSearching
    ? t("agentChat.composer.searchingFiles")
    : hasSearchError
      ? t("agentChat.composer.searchFailed")
      : t("agentChat.composer.noFiles");

  return (
    <SuggestionMenu
      anchorEl={anchorEl}
      open={open}
      widthPx={FILE_MENTION_MENU_WIDTH_PX}
      maxHeightPx={FILE_MENTION_MENU_MAX_HEIGHT_PX}
      selectedItemRef={selectedResultRef}
      selectedItemKey={results[selectedResultIndex]?.path}
      onClose={onClose}
    >
      {results.length === 0 ? (
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            display: "block",
            px: 1,
            py: 0.75,
          }}
        >
          {emptyStateText}
        </Typography>
      ) : (
        results.map((result, index) => {
          const isSelected = index === selectedResultIndex;
          return (
            <Button
              key={result.path}
              ref={isSelected ? selectedResultRef : undefined}
              fullWidth
              size="small"
              aria-label={result.path}
              aria-selected={isSelected}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                onSelect(result);
              }}
              sx={{
                justifyContent: "flex-start",
                px: 1,
                py: 0.5,
                color: isSelected ? "primary.main" : "text.primary",
                bgcolor: isSelected ? "action.selected" : "transparent",
                "&:hover": {
                  bgcolor: "action.hover",
                },
              }}
            >
              <Box sx={{ width: "100%", minWidth: 0, display: "flex", alignItems: "center", gap: 1.5 }}>
                <FileResult
                  path={result.path}
                  isDirectory={result.isDirectory ?? result.path.endsWith("/")}
                  highlightedIndexes={result.highlightedPathIndexes}
                />
              </Box>
            </Button>
          );
        })
      )}
    </SuggestionMenu>
  );
}
