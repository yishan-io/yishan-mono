import { Box, ButtonBase, IconButton, Tooltip, Typography } from "@mui/material";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { GitChangeTotals } from "@renderer/ui/git/GitChangeTotals";
import type { GitChangeFile, GitChangeKind } from "@yishan-io/core/git";
import { useTranslation } from "react-i18next";
import { LuCornerUpLeft } from "react-icons/lu";
import { useChangesListContext } from "./ChangesListContext";
import type { ChangesSection } from "./changesSections";
import { getFileSelectionKey, getRestoreAction, getTrackAction } from "./changesSections";

type Props = {
  file: GitChangeFile;
  section: ChangesSection;
  /** Tree depth, for the indent. */
  depth?: number;
  /** The parent folder, shown faintly after the name in the flat list. */
  dir?: string;
};

/** Pixels each tree level is indented by. */
export const ROW_INDENT = 14;

/** Returns one icon/color pair for one git change kind badge. */
function getChangeColors(kind: GitChangeKind, sectionId: string) {
  if (sectionId === "untracked") {
    return { icon: "?", color: "info.main" };
  }

  if (kind === "renamed") {
    return { icon: "R", color: "info.main" };
  }

  if (kind === "untracked") {
    return { icon: "?", color: "info.main" };
  }

  if (kind === "added") {
    return { icon: "A", color: "success.main" };
  }

  if (kind === "deleted") {
    return { icon: "D", color: "error.main" };
  }

  return { icon: "M", color: "warning.light" };
}

/** Renders a single file row in a git changes section with indicator badge, name, stats and action buttons. */
export function ChangeRow({ file, section, depth = 0, dir = "" }: Props) {
  const { t } = useTranslation();
  const { readOnly, interactions, toggleStaged, revert, openMenu } = useChangesListContext();
  const { action: trackAction, Icon: TrackIcon } = getTrackAction(section.id);
  const restoreAction = getRestoreAction(section.id);
  const isSelected = interactions.selectedFileKeys.has(getFileSelectionKey(section.id, file.path));
  const fileName = file.path.split("/").pop() ?? file.path;
  const indicator = getChangeColors(file.kind, section.id);

  return (
    <Box
      data-testid={`changes-file-${section.id}-${file.path}`}
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu({ file, sectionId: section.id, top: event.clientY, left: event.clientX });
      }}
      draggable={!readOnly}
      onDragStart={readOnly ? undefined : (event) => interactions.handleFileDragStart(event, file, section.id)}
      onDragEnd={readOnly ? undefined : interactions.handleFileDragEnd}
      sx={{
        minHeight: 26,
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        borderRadius: 1,
        bgcolor: isSelected ? "action.selected" : undefined,
        "&:hover": { bgcolor: "action.hover" },
        "&:hover .file-actions, &:focus-within .file-actions": {
          opacity: 1,
          pointerEvents: "auto",
        },
      }}
    >
      <ButtonBase
        onClick={(event) => interactions.handleFileClick(event, file, section)}
        sx={{
          minHeight: 26,
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          pl: `${6 + depth * ROW_INDENT}px`,
          pr: 0.75,
          justifyContent: "flex-start",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0 }}>
          <Box
            data-testid={`changes-file-indicator-${section.id}-${file.path}`}
            sx={{
              width: 12,
              color: indicator.color,
              fontFamily: "monospace",
              fontSize: 11,
              mr: 1,
              flexShrink: 0,
            }}
          >
            {indicator.icon}
          </Box>

          <Typography
            noWrap
            variant="body2"
            data-testid={`changes-file-name-${section.id}-${file.path}`}
            title={file.path}
            sx={{
              flex: 1,
              fontSize: 12,
              minWidth: 0,
              textAlign: "left",
            }}
          >
            <span>{fileName}</span>
            {dir ? (
              <Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>
                {dir}
              </Box>
            ) : null}
          </Typography>

          {file.kind !== "renamed" && (file.additions > 0 || file.deletions > 0) ? (
            <GitChangeTotals
              testId={`changes-file-stats-${section.id}-${file.path}`}
              additions={file.additions}
              deletions={file.deletions}
              hideZeroSides
              sx={{ ml: 1, flexShrink: 0 }}
            />
          ) : null}
        </Box>
      </ButtonBase>

      {readOnly ? null : (
        <Box
          className="file-actions"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: ICON_BUTTON_GAP,
            pr: 0.5,
            opacity: 0,
            pointerEvents: "none",
            transition: "opacity 0.15s ease",
          }}
        >
          {restoreAction ? (
            <Tooltip title={t(`files.git.${restoreAction}File`)} placement="top">
              <IconButton
                aria-label={t(`files.git.${restoreAction}Named`, { name: file.path })}
                onClick={() => revert([file.path])}
              >
                <LuCornerUpLeft size={12} />
              </IconButton>
            </Tooltip>
          ) : null}
          <Tooltip title={t(`files.git.${trackAction}File`)} placement="top">
            <IconButton
              aria-label={t(`files.git.${trackAction}Named`, { name: file.path })}
              onClick={() => toggleStaged(section.id, [file.path])}
            >
              <TrackIcon size={12} />
            </IconButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );
}
