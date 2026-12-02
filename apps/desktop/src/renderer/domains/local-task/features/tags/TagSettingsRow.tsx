import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import type { Tag } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuTrash2 } from "react-icons/lu";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { TagNameField } from "./TagNameField";

type Props = {
  tag: Tag;
  virtualRow: { index: number; size: number; start: number };
  measureElement: (node: Element | null) => void;
  isEditing: boolean;
  onEditingChange: (isEditing: boolean) => void;
  onError: (message: string | null) => void;
  onDelete: () => void;
  onOpenColorPicker: (anchor: HTMLElement) => void;
};

/** Renders one virtualized Local Task tag management row. */
export function TagSettingsRow({
  tag,
  virtualRow,
  measureElement,
  isEditing,
  onEditingChange,
  onError,
  onDelete,
  onOpenColorPicker,
}: Props) {
  const { t } = useTranslation();
  const { isMutationLoading } = useLocalTaskMutationState();

  return (
    <Box
      aria-label={tag.name}
      component="li"
      data-index={virtualRow.index}
      ref={measureElement}
      style={{ transform: `translateY(${virtualRow.start}px)` }}
      sx={{
        "&:hover": { bgcolor: "action.hover" },
        alignItems: "center",
        display: "flex",
        gap: 1,
        height: virtualRow.size,
        left: 0,
        position: "absolute",
        px: 1,
        right: 0,
        top: 0,
        width: "auto",
      }}
    >
      <Box
        component="button"
        type="button"
        aria-label={t("localTask.tags.editColor", { tag: tag.name })}
        disabled={isMutationLoading}
        onClick={(event) => onOpenColorPicker(event.currentTarget)}
        sx={(theme) => ({
          backgroundColor: tag.color ?? theme.palette.text.disabled,
          border: 0,
          borderRadius: "50%",
          cursor: "pointer",
          flex: "0 0 auto",
          height: 12,
          p: 0,
          width: 12,
        })}
      />
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        {isEditing ? (
          <TagNameField tag={tag} onClose={() => onEditingChange(false)} onError={onError} />
        ) : (
          <Box
            component="button"
            type="button"
            disabled={isMutationLoading}
            onClick={() => onEditingChange(true)}
            sx={{
              background: "none",
              border: 0,
              color: "text.primary",
              cursor: "pointer",
              font: "inherit",
              p: 0,
              textAlign: "left",
            }}
          >
            <Typography component="span">{tag.name}</Typography>
          </Box>
        )}
      </Box>
      <Tooltip title={t("localTask.tags.settings.delete", { tag: tag.name })}>
        <Box component="span">
          <IconButton
            aria-label={t("localTask.tags.settings.delete", { tag: tag.name })}
            disabled={isMutationLoading}
            size="small"
            onClick={onDelete}
          >
            <LuTrash2 size={16} />
          </IconButton>
        </Box>
      </Tooltip>
    </Box>
  );
}
