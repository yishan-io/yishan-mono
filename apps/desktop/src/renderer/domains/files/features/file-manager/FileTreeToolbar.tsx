import { Box } from "@mui/material";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import type { ExternalAppId } from "@shared/external-apps/externalApps";
import { useTranslation } from "react-i18next";
import { LuFilePlus2, LuFolderPlus, LuRefreshCw } from "react-icons/lu";
import { OpenInButton } from "./OpenInButton";

type Props = {
  onCreate: (kind: "file" | "folder") => void;
  onRefresh: () => void;
  onOpenInApp: (appId: ExternalAppId) => void;
  onOpenInFileManager: () => void;
};

/** The actions above the file tree. */
export function FileTreeToolbar({ onCreate, onRefresh, onOpenInApp, onOpenInFileManager }: Props) {
  const { t } = useTranslation();

  return (
    <Box
      data-testid="repo-file-tree-toolbar"
      sx={{
        minHeight: 32,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        px: 0.5,
        pr: 3,
        my: 1.1,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP }}>
        <TooltipIconButton label={t("files.actions.createFile")} onClick={() => onCreate("file")}>
          <LuFilePlus2 size={16} />
        </TooltipIconButton>
        <TooltipIconButton label={t("files.actions.createFolder")} onClick={() => onCreate("folder")}>
          <LuFolderPlus size={16} />
        </TooltipIconButton>
        <TooltipIconButton label={t("files.actions.refresh")} onClick={onRefresh}>
          <LuRefreshCw size={16} />
        </TooltipIconButton>
      </Box>
      <OpenInButton onOpenInApp={onOpenInApp} onOpenInFileManager={onOpenInFileManager} />
    </Box>
  );
}
