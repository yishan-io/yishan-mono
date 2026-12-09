import { Typography } from "@mui/material";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { SearchMenu, type SearchMenuItem } from "@renderer/ui/common/SearchMenu";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelectedWorkspace } from "../../hooks/useSelectedWorkspace";
import { useVisibleProjects } from "../../queries/projectLookups";
import { useWorkspaces } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";

/** Shows the active project and picks another one. */
export function ProjectSelector() {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { project, projectId } = useSelectedWorkspace();
  const visibleProjects = useVisibleProjects();
  const workspaces = useWorkspaces();
  const activate = (nextProjectId: string) =>
    workspaceStore.getState().activateProject({
      projectId: nextProjectId,
      workspaceId: workspaces.find((workspace) => workspace.projectId === nextProjectId)?.id ?? "",
    });

  const items: SearchMenuItem[] = visibleProjects.map((candidate) => ({
    id: candidate.id,
    label: candidate.name,
    icon: <ProjectIcon icon={candidate.icon} color={candidate.color} size={14} />,
    selected: candidate.id === projectId,
    onSelect: () => activate(candidate.id),
  }));

  return (
    <>
      <HoverOutlineButton
        aria-label={t("project.selected")}
        startIcon={<ProjectIcon icon={project?.icon} color={project?.color} size={14} />}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ maxWidth: 180 }}
      >
        <Typography variant="body2" noWrap>
          {project?.name ?? t("project.unknown")}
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
