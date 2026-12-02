import { Box } from "@mui/material";
import { useSuppressNativeContextMenuWhileOpen } from "@renderer/hooks/useSuppressNativeContextMenuWhileOpen";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useExternalAppMenu } from "../../hooks/useExternalAppMenu";
import { resolveDestinationDirectoryPath } from "./file-tree/treeRows";
import type { FileTreeContextMenuRequest } from "./file-tree/types";
import type { UseFileTreeOperationsResult } from "./operations/useFileTreeOperations";

type Props = {
  /** What was right-clicked; null while closed. */
  request: FileTreeContextMenuRequest | null;
  ops: UseFileTreeOperationsResult;
  onDelete: (paths: string[]) => void;
  onClose: () => void;
};

/** The context menu of the file tree. */
export function FileMenu({ request, ops, onDelete, onClose }: Props) {
  useSuppressNativeContextMenuWhileOpen(Boolean(request));
  const items = useFileMenuItems(request, ops, onDelete);
  // A stable position keeps an open submenu open when the tree rerenders.
  const x = request?.mouseX;
  const y = request?.mouseY;
  const anchorPosition = useMemo(() => (x !== undefined && y !== undefined ? { top: y, left: x } : undefined), [x, y]);

  return (
    <ContextMenu
      open={Boolean(request)}
      onClose={onClose}
      anchorPosition={anchorPosition}
      marginThreshold={0}
      submenuDirection="left"
      items={items}
    />
  );
}

function useFileMenuItems(
  request: FileTreeContextMenuRequest | null,
  ops: UseFileTreeOperationsResult,
  onDelete: (paths: string[]) => void,
): ContextMenuEntry[] {
  const { t } = useTranslation();
  const path = request?.targetPath ?? "";
  const apps = useExternalAppMenu((appId) => void ops.onOpenInExternalApp({ appId, path: path || undefined }));

  // Only deletion handles more than the entry right-clicked.
  const selectedPaths = request?.selectedPaths ?? [];
  if (selectedPaths.length > 1) {
    return [
      {
        id: "delete",
        label: t("files.actions.deleteMultiple", { count: selectedPaths.length }),
        onSelect: () => onDelete(selectedPaths),
      },
    ];
  }

  const action = (id: string, label: string, run: () => void, disabled = !path): ContextMenuEntry => ({
    id,
    label,
    disabled,
    onSelect: run,
  });
  const divider = (id: string): ContextMenuEntry => ({ kind: "divider", id });
  const items: ContextMenuEntry[] = [];
  if (!path || request?.targetIsDirectory) {
    items.push(
      action("create-file", t("files.actions.createFile"), () => request?.startCreateFile(), false),
      action("create-folder", t("files.actions.createFolder"), () => request?.startCreateFolder(), false),
      divider("divider-create-edit"),
    );
  }
  items.push(
    action("rename", t("files.actions.rename"), () => request?.startRename?.()),
    action("delete", t("files.actions.delete"), () => onDelete([path])),
    divider("divider-edit-clipboard"),
    action("copy", t("files.actions.copy"), () => void ops.onCopyEntry(path)),
    action("cut", t("files.actions.cut"), () => void ops.onCutEntry(path)),
    action(
      "paste",
      t("files.actions.paste"),
      () => void ops.onPasteEntries(resolveDestinationDirectoryPath(path, Boolean(request?.targetIsDirectory))),
      !ops.canPasteEntries,
    ),
    divider("divider-clipboard-path"),
    action("copy-path", t("files.actions.copyPath"), () => void ops.onCopyPath(path)),
    action("copy-relative-path", t("files.actions.copyRelativePath"), () => void ops.onCopyRelativePath(path)),
    action(
      "open-in-file-manager",
      t(getRendererPlatform() === "win32" ? "files.actions.openInExplorer" : "files.actions.openInFinder"),
      () => void ops.onOpenInFileManager(path),
    ),
  );
  if (!path || apps.items.length === 0) return items;

  items.push(divider("open-in-external-app-divider"));
  const { lastUsed } = apps;
  if (lastUsed) {
    items.push({
      id: "open-in-last-used-external-app-menu-item",
      label: t("files.actions.openInExternalAppQuick", { app: lastUsed.label }),
      endAdornment: <Box component="img" src={lastUsed.iconSrc} alt="" sx={{ width: 16, height: 16, ml: 1 }} />,
      onSelect: () => void ops.onOpenInExternalApp({ appId: lastUsed.id, path }),
    });
  }
  items.push({
    id: "open-in-external-app-menu-item",
    label: t("files.actions.openInExternalApp"),
    items: apps.items,
  });
  return items;
}
