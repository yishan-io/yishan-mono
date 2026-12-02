import { Box } from "@mui/material";
import { deleteLocalFolder, useWorkspaces } from "@renderer/domains/workspace";
import { useSuppressNativeContextMenuWhileOpen } from "@renderer/hooks/useSuppressNativeContextMenuWhileOpen";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { type ExternalAppId, findExternalAppPreset } from "../../../../shared/contracts/externalApps";
import { isLocalCheckout } from "./isLocalCheckout";
import { closeNavigatorOverlay, openNavigatorOverlay, useNavigatorOverlay } from "./navigatorOverlayStore";
import { openWorkspaceInExternalApp, openWorkspaceInFileManager } from "./openWorkspaceRoot";
import { useWorkspaceExternalAppMenu } from "./useWorkspaceExternalAppMenu";

/** The context menu of one workspace row. */
export function WorkspaceMenu() {
  const { t } = useTranslation();
  const menu = useNavigatorOverlay("workspaceMenu");
  const workspaceId = menu?.workspaceId ?? "";
  const workspace = useWorkspaces()?.find((item) => item.id === workspaceId);
  const isFolder = workspace?.kind === "folder";
  const externalAppItems = useExternalAppItems(workspaceId);

  useSuppressNativeContextMenuWhileOpen(Boolean(menu));

  const { openWorkspaceInFileManagerActionLabel } = useWorkspaceExternalAppMenu();
  const items: ContextMenuEntry[] = [
    {
      id: "workspace-open-in-file-manager",
      label: openWorkspaceInFileManagerActionLabel,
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
        onSelect: () => openNavigatorOverlay({ kind: "renameWorkspace", projectId: workspace.projectId, workspaceId }),
      },
      {
        id: "workspace-delete",
        label: t("workspace.actions.delete"),
        onSelect: () => openNavigatorOverlay({ kind: "deleteWorkspace", workspaceId }),
      },
    );
  }

  return (
    <ContextMenu
      open={Boolean(menu)}
      onClose={() => closeNavigatorOverlay("workspaceMenu")}
      items={items}
      {...menu?.anchor}
    />
  );
}

/** The entries that open the workspace in an external app; empty when no app is available. */
function useExternalAppItems(workspaceId: string): ContextMenuEntry[] {
  const { t } = useTranslation();
  const {
    canOpenWorkspaceInExternalApp,
    externalAppMenuEntries,
    lastUsedWorkspaceExternalAppPreset: lastUsed,
    openWorkspaceInLastUsedExternalAppActionLabel,
  } = useWorkspaceExternalAppMenu();

  const toAppItems = (appId: ExternalAppId): ContextMenuEntry[] => {
    const preset = findExternalAppPreset(appId);
    if (!preset) return [];
    return [
      {
        id: preset.id,
        label: preset.label,
        icon: <AppIcon src={preset.iconSrc} />,
        onSelect: () => openWorkspaceInExternalApp(workspaceId, preset.id),
      },
    ];
  };
  const appItems = externalAppMenuEntries.flatMap((entry): ContextMenuEntry[] =>
    entry.kind === "app"
      ? toAppItems(entry.appId)
      : [
          {
            id: `group-${entry.id}`,
            label: entry.label,
            icon: <AppIcon src={entry.iconSrc} />,
            items: entry.appIds.flatMap(toAppItems),
          },
        ],
  );
  if (!canOpenWorkspaceInExternalApp || appItems.length === 0) return [];

  const submenu: ContextMenuEntry = {
    id: "workspace-open-external-app-submenu",
    label: t("workspace.actions.openInExternalApp"),
    items: appItems,
  };

  if (!lastUsed) return [submenu];
  return [
    {
      id: "workspace-open-last-used-external-app",
      label: openWorkspaceInLastUsedExternalAppActionLabel,
      endAdornment: <AppIcon src={lastUsed.iconSrc} ml={1} />,
      onSelect: () => openWorkspaceInExternalApp(workspaceId, lastUsed.id),
    },
    submenu,
  ];
}

function AppIcon({ src, ml }: { src: string; ml?: number }) {
  return <Box component="img" src={src} alt="" sx={{ width: 16, height: 16, ml }} />;
}
