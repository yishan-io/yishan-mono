import { Box } from "@mui/material";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { LuArchive, LuFolderOpen, LuPencil, LuSquareArrowOutUpRight, LuTrash2 } from "react-icons/lu";
import { useExternalAppMenu } from "../../../hooks/useExternalAppMenu";
import { useWorkspaces } from "../../../queries/workspaceLookups";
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
      label: t(fileManagerLabelKey(isFolder)),
      icon: <LuFolderOpen size={14} />,
      onSelect: () => openWorkspaceInFileManager(workspaceId),
    },
  ];
  if (!isFolder) items.push(...externalAppItems);
  if (workspace && isFolder) {
    items.push({
      id: "workspace-folder-edit",
      label: t("workspace.actions.editFolder"),
      icon: <LuPencil size={14} />,
      onSelect: () => openPopup({ kind: "editFolder", workspaceId }),
    });
    items.push({ kind: "divider", id: "workspace-folder-delete-divider" });
    items.push({
      id: "workspace-folder-delete",
      label: t("workspace.actions.deleteFolder"),
      icon: <LuTrash2 size={14} />,
      onSelect: () => openPopup({ kind: "deleteFolder", workspaceId }),
    });
  }

  if (workspace && !isFolder && workspace.kind !== "primary") {
    items.push(
      {
        id: "workspace-rename",
        label: t("workspace.actions.rename"),
        icon: <LuPencil size={14} />,
        onSelect: () => openPopup({ kind: "renameWorkspace", workspaceId }),
      },
      { kind: "divider", id: "workspace-delete-divider" },
      {
        id: "workspace-delete",
        label: t("workspace.actions.delete"),
        // The archive icon of the row's close button.
        icon: <LuArchive size={14} />,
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
    icon: <LuSquareArrowOutUpRight size={14} />,
    items,
  };

  if (!lastUsed) return [submenu];

  return [
    {
      id: "workspace-open-last-used-external-app",
      label: t("workspace.actions.openInExternalAppQuick", { app: lastUsed.label }),
      icon: <LuSquareArrowOutUpRight size={14} />,
      endAdornment: <Box component="img" src={lastUsed.iconSrc} alt="" sx={{ width: 16, height: 16, ml: 1 }} />,
      onSelect: () => openWorkspaceInExternalApp(workspaceId, lastUsed.id),
    },
    submenu,
  ];
}

/** The label of the entry that shows the folder or workspace in the platform's file manager. */
function fileManagerLabelKey(isFolder: boolean): string {
  const isWindows = getRendererPlatform() === "win32";
  if (isFolder) return isWindows ? "workspace.actions.openFolderInExplorer" : "workspace.actions.openFolderInFinder";
  return isWindows ? "workspace.actions.openInExplorer" : "workspace.actions.openInFinder";
}
