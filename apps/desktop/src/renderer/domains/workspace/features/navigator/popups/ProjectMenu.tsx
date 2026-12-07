import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { LuSettings, LuTrash2 } from "react-icons/lu";
import { closePopup, openPopup, usePopup } from "./navigatorPopupStore";

/** The menu of one project row. */
export function ProjectMenu() {
  const { t } = useTranslation();
  const menu = usePopup("projectMenu");
  const projectId = menu?.projectId ?? "";

  const items: ContextMenuEntry[] = [
    {
      id: "repo-config",
      label: t("project.actions.config"),
      icon: <LuSettings size={14} />,
      onSelect: () => openPopup({ kind: "projectConfig", projectId }),
    },
    { kind: "divider", id: "repo-delete-divider" },
    {
      id: "repo-delete",
      label: t("project.actions.delete"),
      icon: <LuTrash2 size={14} />,
      onSelect: () => openPopup({ kind: "deleteProject", projectId }),
    },
  ];

  return <ContextMenu open={Boolean(menu)} onClose={() => closePopup("projectMenu")} items={items} {...menu?.anchor} />;
}
