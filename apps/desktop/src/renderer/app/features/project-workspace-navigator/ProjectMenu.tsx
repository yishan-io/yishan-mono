import { useSuppressNativeContextMenuWhileOpen } from "@renderer/hooks/useSuppressNativeContextMenuWhileOpen";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { LuSettings, LuTrash2 } from "react-icons/lu";
import { closeNavigatorOverlay, openNavigatorOverlay, useNavigatorOverlay } from "./navigatorOverlayStore";

/** The menu of one project row. */
export function ProjectMenu() {
  const { t } = useTranslation();
  const menu = useNavigatorOverlay("projectMenu");
  const projectId = menu?.projectId ?? "";

  useSuppressNativeContextMenuWhileOpen(Boolean(menu));

  const items: ContextMenuEntry[] = [
    {
      id: "repo-config",
      label: t("project.actions.config"),
      icon: <LuSettings size={14} />,
      onSelect: () => openNavigatorOverlay({ kind: "projectConfig", projectId }),
    },
    {
      id: "repo-delete",
      label: t("project.actions.delete"),
      icon: <LuTrash2 size={14} />,
      onSelect: () => openNavigatorOverlay({ kind: "deleteProject", projectId }),
    },
  ];

  return (
    <ContextMenu
      open={Boolean(menu)}
      onClose={() => closeNavigatorOverlay("projectMenu")}
      items={items}
      {...menu?.anchor}
    />
  );
}
