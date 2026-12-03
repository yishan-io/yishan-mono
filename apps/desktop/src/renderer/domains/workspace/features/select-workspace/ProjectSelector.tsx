import { Typography } from "@mui/material";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { SearchMenu, type SearchMenuItem } from "@renderer/ui/common/SearchMenu";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuFolder } from "react-icons/lu";
import { useActiveSelection } from "../../hooks/useActiveSelection";
import { isFolderWorkspace } from "../../local-folder/localFolder";
import { workspaceName } from "../../naming/workspaceDisplayNames";
import { filterVisibleProjects } from "../../projectRules";
import { useProjects, useVisibleProjectIds } from "../../state/projectLookups";
import { useWorkspaces } from "../../state/workspaceLookups";
import { workspaceSelectionStore } from "../../state/workspaceSelectionStore";
import { resolveWorkspaceIdForProject } from "../../workspaceTypes";

/** Shows the active project and picks another one. */
export function ProjectSelector() {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { project, projectId, isLocalFolder } = useActiveSelection();
  const visibleProjects = filterVisibleProjects(useProjects(), useVisibleProjectIds() ?? []);
  const workspaces = useWorkspaces();
  const folderWorkspaces = workspaces.filter(isFolderWorkspace);
  const activate = (nextProjectId: string) =>
    workspaceSelectionStore.getState().activateProject({
      projectId: nextProjectId,
      workspaceId: resolveWorkspaceIdForProject(workspaces, nextProjectId),
    });

  const items: SearchMenuItem[] = visibleProjects.map((candidate) => ({
    id: candidate.id,
    label: candidate.name,
    icon: renderProjectIcon(candidate.icon ?? undefined, 14),
    selected: candidate.id === projectId,
    onSelect: () => activate(candidate.id),
  }));

  if (folderWorkspaces.length > 0) {
    items.push({
      id: LOCAL_FOLDER_PROJECT_ID,
      label: t("project.list.localFolders"),
      icon: <LuFolder size={14} />,
      searchText: folderWorkspaces.map(workspaceName).join("\n"),
      selected: isLocalFolder,
      onSelect: () => activate(LOCAL_FOLDER_PROJECT_ID),
    });
  }

  return (
    <>
      <HoverOutlineButton
        aria-label={t("project.selected")}
        startIcon={renderProjectIcon(project?.icon ?? undefined, 14)}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ maxWidth: 180 }}
      >
        <Typography variant="body2" noWrap>
          {project?.name ?? (isLocalFolder ? t("project.list.localFolders") : t("project.unknown"))}
        </Typography>
      </HoverOutlineButton>
      <SearchMenu
        anchorEl={anchorEl}
        placeholder={t("org.menu.search.repo")}
        items={items}
        onClose={() => setAnchorEl(null)}
      />
    </>
  );
}
