import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu, type ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import { useTranslation } from "react-i18next";
import { LuFolderOpen, LuGitBranch, LuSettings, LuTrash2 } from "react-icons/lu";
import { isGitProject, projectPrimaryWorkspace, useProject } from "../../../queries/projectLookups";
import { closePopup, openPopup, usePopup } from "./navigatorPopupStore";
import { openWorkspaceInFileManager } from "./openWorkspaceFolder";

/** The menu of one project row; a folder project's row also opens its folder and upgrades it to a Git project. */
export function ProjectMenu() {
  const { t } = useTranslation();
  const menu = usePopup("projectMenu");
  const projectId = menu?.projectId ?? "";
  const project = useProject(projectId);
  const folderWorkspace = project && !isGitProject(project) ? projectPrimaryWorkspace(project) : undefined;

  const items: ContextMenuEntry[] = [];
  if (folderWorkspace) {
    const isWindows = getRendererPlatform() === "win32";
    items.push({
      id: "repo-open-in-file-manager",
      label: t(isWindows ? "workspace.actions.openFolderInExplorer" : "workspace.actions.openFolderInFinder"),
      icon: <LuFolderOpen size={14} />,
      onSelect: () => openWorkspaceInFileManager(folderWorkspace.id),
    });
    items.push({
      id: "repo-upgrade-to-git",
      label: t("project.actions.upgradeToGit"),
      icon: <LuGitBranch size={14} />,
      onSelect: () => openPopup({ kind: "upgradeProject", projectId }),
    });
  }
  items.push(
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
  );

  return <ContextMenu open={Boolean(menu)} onClose={() => closePopup("projectMenu")} items={items} {...menu?.anchor} />;
}
