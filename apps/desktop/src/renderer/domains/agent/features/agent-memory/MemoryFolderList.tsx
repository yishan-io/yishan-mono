import { Alert, Box, Stack, Typography } from "@mui/material";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { FolderView } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";

type Props = {
  folders: FolderView[] | undefined;
  error: unknown;
  disabled: boolean;
  onRemove: (path: string) => void;
};

/** The folders linked to one scope: each with how many notes are indexed from it, or why it is not indexed. */
export function MemoryFolderList({ folders, error, disabled, onRemove }: Props) {
  const { t } = useTranslation();
  if (error) {
    return <Alert severity="error">{getErrorMessage(error)}</Alert>;
  }

  if (folders && folders.length === 0) {
    return <EmptyListText>{t("settings.memory.folders.empty")}</EmptyListText>;
  }

  return (
    <Box>
      {(folders ?? []).map((folder) => (
        <Stack
          key={folder.path}
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", py: 0.75, borderBottom: 1, borderColor: "divider" }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" noWrap title={folder.path}>
              {folder.path}
            </Typography>
            <Typography variant="caption" color="textSecondary" component="div">
              {t("settings.memory.folders.files", { count: folder.files })}
            </Typography>
          </Box>
          {folder.problem ? (
            <StatusBadge
              tone="warning"
              label={t(`settings.memory.folders.problems.${folder.problem}`, folder.problem)}
            />
          ) : null}
          <TooltipIconButton
            size="small"
            label={t("settings.memory.folders.remove")}
            disabled={disabled}
            onClick={() => onRemove(folder.path)}
          >
            <LuX size={14} />
          </TooltipIconButton>
        </Stack>
      ))}
    </Box>
  );
}
