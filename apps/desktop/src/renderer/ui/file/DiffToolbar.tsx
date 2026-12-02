import { Box, IconButton, Tooltip, Typography } from "@mui/material";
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

type Props = {
  fileCount: number;
  totalAdditions: number;
  totalDeletions: number;
  allExpanded: boolean;
  allCollapsed: boolean;
  changesOnly: boolean;
  sideBySide: boolean;
  wrapLines: boolean;
  onFoldAll: () => void;
  onUnfoldAll: () => void;
  onToggleChangesOnly: () => void;
  onToggleSideBySide: () => void;
  onToggleWrapLines: () => void;
  onToggleSearch: () => void;
};

export function DiffToolbar({
  fileCount,
  totalAdditions,
  totalDeletions,
  allExpanded,
  allCollapsed,
  changesOnly,
  sideBySide,
  wrapLines,
  onFoldAll,
  onUnfoldAll,
  onToggleChangesOnly,
  onToggleSideBySide,
  onToggleWrapLines,
  onToggleSearch,
}: Props) {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        minHeight: 34,
        px: 1.5,
        borderBottom: 1,
        borderColor: "divider",
        display: "flex",
        alignItems: "center",
        gap: 0.25,
        flexShrink: 0,
        bgcolor: (muiTheme) =>
          muiTheme.palette.mode === "dark" ? "background.default" : muiTheme.palette.background.paper,
      }}
    >
      <Typography
        variant="caption"
        noWrap
        sx={{
          color: "text.secondary",
          flex: 1,
        }}
      >
        {t("files.diffToolbar.changed", { count: fileCount })}
        {totalAdditions > 0 && (
          <Box component="span" sx={{ ml: 1, color: "success.main" }}>
            +{totalAdditions}
          </Box>
        )}
        {totalDeletions > 0 && (
          <Box component="span" sx={{ ml: 1, color: "error.main" }}>
            -{totalDeletions}
          </Box>
        )}
      </Typography>
      <Tooltip title={allExpanded ? t("files.diffToolbar.allExpanded") : t("files.diffToolbar.fold")}>
        <Box component="span">
          <IconButton
            aria-label={t("files.diffToolbar.fold")}
            onClick={onFoldAll}
            disabled={allCollapsed}
            sx={{ ml: 0.25 }}
          >
            <LuChevronsDownUp size={14} />
          </IconButton>
        </Box>
      </Tooltip>
      <Tooltip title={allCollapsed ? t("files.diffToolbar.allCollapsed") : t("files.diffToolbar.unfold")}>
        <Box component="span">
          <IconButton
            aria-label={t("files.diffToolbar.unfold")}
            onClick={onUnfoldAll}
            disabled={allExpanded}
            sx={{ ml: 0.25 }}
          >
            <LuChevronsUpDown size={14} />
          </IconButton>
        </Box>
      </Tooltip>
      <Tooltip title={changesOnly ? t("files.diffToolbar.showAll") : t("files.diffToolbar.showChanges")}>
        <IconButton aria-label={t("files.diffToolbar.toggleChanges")} onClick={onToggleChangesOnly} sx={{ ml: 0.25 }}>
          {changesOnly ? <LuFileText size={14} /> : <LuDiff size={14} />}
        </IconButton>
      </Tooltip>
      <Tooltip title={sideBySide ? t("files.diffToolbar.inline") : t("files.diffToolbar.sideBySide")}>
        <IconButton aria-label={t("files.diffToolbar.toggleSideBySide")} onClick={onToggleSideBySide} sx={{ ml: 0.25 }}>
          {sideBySide ? <LuStretchVertical size={14} /> : <LuStretchHorizontal size={14} />}
        </IconButton>
      </Tooltip>
      <Tooltip title={wrapLines ? t("files.diffToolbar.noWrap") : t("files.diffToolbar.wrap")}>
        <IconButton aria-label={t("files.diffToolbar.toggleWrap")} onClick={onToggleWrapLines} sx={{ ml: 0.25 }}>
          <LuWrapText size={14} />
        </IconButton>
      </Tooltip>
      <Tooltip title={t("files.diffToolbar.find")}>
        <IconButton aria-label={t("files.diffToolbar.toggleSearch")} onClick={onToggleSearch} sx={{ ml: 0.25 }}>
          <LuSearch size={14} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
