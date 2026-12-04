import { Box } from "@mui/material";
import { useExternalAppMenu } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import type { ExternalAppId } from "@shared/external-apps/externalApps";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";

const FILE_MANAGER = { label: "Finder", iconSrc: "app-icons/finder.png" };

type Props = {
  onOpenInApp: (appId: ExternalAppId) => void;
  onOpenInFileManager: () => void;
};

/** Opens the workspace in the app used last, or in one picked from a menu. */
export function OpenInButton({ onOpenInApp, onOpenInFileManager }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isFileManagerLast, setIsFileManagerLast] = useState(false);
  const openInApp = (appId: ExternalAppId) => {
    setAnchorEl(null);
    setIsFileManagerLast(false);
    onOpenInApp(appId);
  };
  const openInFileManager = () => {
    setIsFileManagerLast(true);
    onOpenInFileManager();
  };
  const { isSupported, items, lastUsed } = useExternalAppMenu(openInApp);
  if (!isSupported) return null;

  const app = isFileManagerLast ? null : lastUsed;
  const { label, iconSrc } = app ?? FILE_MANAGER;
  const openInLabel = t("files.actions.openInExternalApp");
  const fileManagerLabel = t(
    getRendererPlatform() === "win32" ? "files.actions.openInExplorer" : "files.actions.openInFinder",
  );
  const menuItems: ContextMenuEntry[] = [
    {
      id: "system-file-manager",
      label: fileManagerLabel,
      icon: <Box component="img" src={FILE_MANAGER.iconSrc} alt="" sx={{ width: 16, height: 16 }} />,
      onSelect: openInFileManager,
    },
    ...items,
  ];

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          borderRadius: 1,
          border: 1,
          borderColor: "divider",
          overflow: "hidden",
        }}
      >
        <TooltipIconButton
          label={app || isFileManagerLast ? `${openInLabel} (${label})` : fileManagerLabel}
          onClick={() => (app ? openInApp(app.id) : openInFileManager())}
          sx={{ borderRadius: 0, px: 0.5 }}
        >
          <Box component="img" src={iconSrc} alt={label} sx={{ width: 20, height: 20, flexShrink: 0 }} />
        </TooltipIconButton>
        <Box sx={{ width: 1, alignSelf: "stretch", bgcolor: "divider" }} />
        <TooltipIconButton
          label={openInLabel}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          sx={{ borderRadius: 0, px: 0.25 }}
        >
          <LuChevronDown size={12} />
        </TooltipIconButton>
      </Box>
      <ContextMenu
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorEl={anchorEl}
        items={menuItems}
        paperSx={{ minWidth: 180 }}
      />
    </>
  );
}
