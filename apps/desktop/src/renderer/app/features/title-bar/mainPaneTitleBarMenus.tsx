import { workspaceName } from "@renderer/domains/workspace";
import { SearchMenu, type SearchMenuItem } from "@renderer/ui/common/SearchMenu";
import type { NotificationColor } from "@renderer/ui/notification/notificationTone";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useTranslation } from "react-i18next";
import { LuFolder } from "react-icons/lu";
import { renderWorkspaceKindIcon } from "./mainPaneTitleBar";

type RepoSelectorMenuProps = {
  anchorEl: HTMLElement | null;
  projects: ProjectWithWorkspaces[];
  /** Local folder workspaces shown under a synthetic "Local Folders" entry. */
  localFolderWorkspaces: WorkspaceRecord[];
  isLocalFolderSelected: boolean;
  selectedProjectId: string;
  /** Activates one project; the caller resolves the workspace for it. */
  onSelect: (projectId: string) => void;
  onClose: () => void;
};

/** Picks the active project. */
export function RepoSelectorMenu({
  anchorEl,
  projects,
  localFolderWorkspaces,
  isLocalFolderSelected,
  selectedProjectId,
  onSelect,
  onClose,
}: RepoSelectorMenuProps) {
  const { t } = useTranslation();
  const items: SearchMenuItem[] = projects.map((project) => ({
    id: project.id,
    label: project.name,
    icon: renderProjectIcon(project.icon ?? undefined, 14),
    selected: project.id === selectedProjectId,
    onSelect: () => onSelect(project.id),
  }));

  if (localFolderWorkspaces.length > 0) {
    items.push({
      id: LOCAL_FOLDER_PROJECT_ID,
      label: t("project.list.localFolders"),
      icon: <LuFolder size={14} />,
      searchText: localFolderWorkspaces.map(workspaceName).join("\n"),
      selected: isLocalFolderSelected,
      onSelect: () => onSelect(LOCAL_FOLDER_PROJECT_ID),
    });
  }

  return <SearchMenu anchorEl={anchorEl} placeholder={t("org.menu.search.repo")} items={items} onClose={onClose} />;
}

type WorkspaceSelectorMenuProps = {
  anchorEl: HTMLElement | null;
  workspaces: WorkspaceRecord[];
  selectedWorkspaceId: string;
  primaryWorkspaceId: string | undefined;
  resolveWorkspaceIconColor: (workspaceId: string) => NotificationColor;
  /** Activates one workspace; the caller resolves the project for it. */
  onSelect: (workspace: WorkspaceRecord) => void;
  onClose: () => void;
};

/** Picks the active workspace of the project. */
export function WorkspaceSelectorMenu({
  anchorEl,
  workspaces,
  selectedWorkspaceId,
  primaryWorkspaceId,
  resolveWorkspaceIconColor,
  onSelect,
  onClose,
}: WorkspaceSelectorMenuProps) {
  const { t } = useTranslation();
  const items = workspaces.map((workspace) => ({
    id: workspace.id,
    label: workspaceName(workspace),
    icon: renderWorkspaceKindIcon(workspace, workspace.id === primaryWorkspaceId, 14),
    iconColor: resolveWorkspaceIconColor(workspace.id),
    selected: workspace.id === selectedWorkspaceId,
    onSelect: () => onSelect(workspace),
  }));

  return (
    <SearchMenu anchorEl={anchorEl} placeholder={t("org.menu.search.workspace")} items={items} onClose={onClose} />
  );
}
