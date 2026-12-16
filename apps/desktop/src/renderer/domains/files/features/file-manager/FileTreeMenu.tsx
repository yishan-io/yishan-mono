import { Box } from "@mui/material";
import { RightPaneActions } from "@renderer/app/contracts/rightPanels";
import { useExternalAppMenu } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import type { ExternalAppId } from "@shared/external-apps/externalApps";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis } from "react-icons/lu";

type Props = {
  onCreate: (kind: "file" | "folder") => void;
  onRefresh: () => void;
  onOpenInApp: (appId: ExternalAppId) => void;
  onOpenInFileManager: () => void;
};

/** The file tree's actions behind one faint ⋯ in the pane's tab row: create, refresh and open in. */
export function FileTreeMenu({ onCreate, onRefresh, onOpenInApp, onOpenInFileManager }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const apps = useExternalAppMenu(onOpenInApp);
  const label = t("files.actions.menu");
  const items: ContextMenuEntry[] = [
    { id: "create-file", label: t("files.actions.createFile"), onSelect: () => onCreate("file") },
    { id: "create-folder", label: t("files.actions.createFolder"), onSelect: () => onCreate("folder") },
    { id: "refresh", label: t("files.actions.refresh"), onSelect: onRefresh },
    { kind: "divider", id: "divider-open" },
    {
      id: "open-in-file-manager",
      label: t(getRendererPlatform() === "win32" ? "files.actions.openInExplorer" : "files.actions.openInFinder"),
      onSelect: onOpenInFileManager,
    },
  ];
  const { lastUsed } = apps;
  if (apps.isSupported && lastUsed) {
    items.push({
      id: "open-in-last-used-app",
      label: t("files.actions.openInExternalAppQuick", { app: lastUsed.label }),
      endAdornment: <Box component="img" src={lastUsed.iconSrc} alt="" sx={{ width: 16, height: 16, ml: 1 }} />,
      onSelect: () => onOpenInApp(lastUsed.id),
    });
  }

  if (apps.isSupported && apps.items.length > 0) {
    items.push({ id: "open-in-app", label: t("files.actions.openInExternalApp"), items: apps.items });
  }

  return (
    <RightPaneActions>
      <TooltipIconButton
        label={label}
        size="small"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ color: "text.secondary" }}
      >
        <LuEllipsis size={16} />
      </TooltipIconButton>
      <ContextMenu
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorEl={anchorEl}
        items={items}
        submenuDirection="left"
        paperSx={{ minWidth: 200 }}
      />
    </RightPaneActions>
  );
}
