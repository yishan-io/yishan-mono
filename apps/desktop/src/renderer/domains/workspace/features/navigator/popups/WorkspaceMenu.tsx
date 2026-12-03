import { Box } from "@mui/material";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { deleteLocalFolder } from "../../../commands/localFolderCommands";
import { useExternalAppMenu } from "../../../hooks/useExternalAppMenu";
import { isLocalCheckout } from "../../../state/isLocalCheckout";
import { useWorkspaces } from "../../../state/workspaceLookups";
import { closePopup, openPopup, usePopup } from "./navigatorPopupStore";
import { openWorkspaceInExternalApp, openWorkspaceInFileManager } from "./openWorkspaceFolder";

/** The context menu of one workspace row. */
export function WorkspaceMenu() {
  const { t } = useTranslation();
  const menu = usePopup("workspaceMenu");
  const workspaceId = menu?.workspaceId ?? "";
  const workspace = useWorkspaces()?.find((item) => item.id === workspaceId);
  const isFolder = workspace?.kind === "folder";
  const externalAppItems = useExternalAppItems(workspaceId);

  const items: ContextMenuEntry[] = [
    {
      id: "workspace-open-in-file-manager",
      label: t(
        getRendererPlatform() === "win32" ? "workspace.actions.openInExplorer" : "workspace.actions.openInFinder",
      ),
      onSelect: () => openWorkspaceInFileManager(workspaceId),
    },
  ];
  if (!isFolder) items.push(...externalAppItems);
  if (workspace && isFolder) {
    items.push({
      id: "workspace-folder-delete",
      label: t("workspace.actions.deleteFolder"),
      onSelect: () => deleteLocalFolder(workspaceId),
    });
  }

  if (workspace && !isFolder && !isLocalCheckout(workspace)) {
    items.push(
      {
        id: "workspace-rename",
        label: t("workspace.actions.rename"),
        onSelect: () => openPopup({ kind: "renameWorkspace", projectId: workspace.projectId, workspaceId }),
      },
      {
        id: "workspace-delete",
        label: t("workspace.actions.delete"),
        onSelect: () => openPopup({ kind: "deleteWorkspace", workspaceId }),
      },
    );
  }

  return (
    <ContextMenu open={Boolean(menu)} onClose={() => closePopup("workspaceMenu")} items={items} {...menu?.anchor} />
  );
}

/** The entries that open the workspace in an external app; empty when no app is available. */
function useExternalAppItems(workspaceId: string): ContextMenuEntry[] {
  const { t } = useTranslation();
  const { items, lastUsed } = useExternalAppMenu((appId) => openWorkspaceInExternalApp(workspaceId, appId));
  if (items.length === 0) return [];

  const submenu: ContextMenuEntry = {
    id: "workspace-open-external-app-submenu",
    label: t("workspace.actions.openInExternalApp"),
    items,
  };

  if (!lastUsed) return [submenu];

  return [
    {
      id: "workspace-open-last-used-external-app",
      label: t("workspace.actions.openInExternalAppQuick", { app: lastUsed.label }),
      endAdornment: <Box component="img" src={lastUsed.iconSrc} alt="" sx={{ width: 16, height: 16, ml: 1 }} />,
      onSelect: () => openWorkspaceInExternalApp(workspaceId, lastUsed.id),
    },
    submenu,
  ];
}
