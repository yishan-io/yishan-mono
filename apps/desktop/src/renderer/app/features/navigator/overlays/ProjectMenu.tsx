import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { LuSettings, LuTrash2 } from "react-icons/lu";
import { closeOverlay, openOverlay, useOverlay } from "./overlayStore";

/** The menu of one project row. */
export function ProjectMenu() {
  const { t } = useTranslation();
  const menu = useOverlay("projectMenu");
  const projectId = menu?.projectId ?? "";

  const items: ContextMenuEntry[] = [
    {
      id: "repo-config",
      label: t("project.actions.config"),
      icon: <LuSettings size={14} />,
      onSelect: () => openOverlay({ kind: "projectConfig", projectId }),
    },
    {
      id: "repo-delete",
      label: t("project.actions.delete"),
      icon: <LuTrash2 size={14} />,
      onSelect: () => openOverlay({ kind: "deleteProject", projectId }),
    },
  ];

  return (
    <ContextMenu open={Boolean(menu)} onClose={() => closeOverlay("projectMenu")} items={items} {...menu?.anchor} />
  );
}
