import { Box, Menu, MenuItem, Typography } from "@mui/material";
import { workspaceName } from "@renderer/domains/workspace";
import type { WorkspaceNotificationColor } from "@renderer/ui/notification/workspaceNotificationTone";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { LuFolder } from "react-icons/lu";
import { MenuSearchField, renderWorkspaceKindIcon } from "./mainPaneTitleBar";

type RepoSelectorMenuProps = {
  open: boolean;
  anchorEl: HTMLElement | null;
  repoSearchValue: string;
  setRepoSearchValue: (value: string) => void;
  filteredRepoOptions: ProjectWithWorkspaces[];
  /** Local folder workspaces shown under a synthetic "Local Folders" entry. */
  localFolderWorkspaces: WorkspaceRecord[];
  isLocalFolderSelected: boolean;
  selectedProjectId: string;
  /** Activates one project; the caller resolves the workspace for it. */
  activateProject: (projectId: string) => void;
  setRepoMenuAnchorEl: (value: HTMLElement | null) => void;
  setWorkspaceMenuAnchorEl: (value: HTMLElement | null) => void;
  setWorkspaceSearchValue: (value: string) => void;
  t: (key: string) => string;
};

export function RepoSelectorMenu({
  open,
  anchorEl,
  repoSearchValue,
  setRepoSearchValue,
  filteredRepoOptions,
  localFolderWorkspaces,
  isLocalFolderSelected,
  selectedProjectId,
  activateProject,
  setRepoMenuAnchorEl,
  setWorkspaceMenuAnchorEl,
  setWorkspaceSearchValue,
  t,
}: RepoSelectorMenuProps) {
  const visibleLocalFolderWorkspaces = localFolderWorkspaces.filter((workspace) =>
    workspaceName(workspace).toLowerCase().includes(repoSearchValue.trim().toLowerCase()),
  );
  return (
    <Menu
      open={open}
      anchorEl={anchorEl}
      onClose={() => {
        setRepoMenuAnchorEl(null);
        setRepoSearchValue("");
      }}
    >
      <MenuSearchField placeholder={t("org.menu.search.repo")} value={repoSearchValue} onChange={setRepoSearchValue} />
      {filteredRepoOptions.map((repo) => (
        <MenuItem
          key={repo.id}
          selected={repo.id === selectedProjectId}
          onClick={() => {
            activateProject(repo.id);
            setRepoMenuAnchorEl(null);
            setWorkspaceMenuAnchorEl(null);
            setRepoSearchValue("");
            setWorkspaceSearchValue("");
          }}
        >
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", mr: 1 }}>
            {renderProjectIcon(repo.icon ?? undefined, 14)}
          </Box>
          <Typography variant="body2" noWrap>
            {repo.name}
          </Typography>
        </MenuItem>
      ))}
      {visibleLocalFolderWorkspaces.length > 0 ? (
        <MenuItem
          selected={isLocalFolderSelected}
          onClick={() => {
            activateProject(LOCAL_FOLDER_PROJECT_ID);
            setRepoMenuAnchorEl(null);
            setWorkspaceMenuAnchorEl(null);
            setRepoSearchValue("");
            setWorkspaceSearchValue("");
          }}
        >
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", mr: 1 }}>
            <LuFolder size={14} />
          </Box>
          <Typography variant="body2" noWrap>
            {t("project.list.localFolders")}
          </Typography>
        </MenuItem>
      ) : null}
    </Menu>
  );
}

type WorkspaceSelectorMenuProps = {
  open: boolean;
  anchorEl: HTMLElement | null;
  workspaceSearchValue: string;
  setWorkspaceSearchValue: (value: string) => void;
  filteredWorkspaceOptions: WorkspaceRecord[];
  selectedWorkspaceId: string;
  /** Activates one workspace; the caller resolves the project for it. */
  activateWorkspace: (workspace: WorkspaceRecord) => void;
  setWorkspaceMenuAnchorEl: (value: HTMLElement | null) => void;
  resolveWorkspaceIconColor: (workspaceId: string) => WorkspaceNotificationColor;
  primaryWorkspaceId: string | undefined;
  t: (key: string) => string;
};

export function WorkspaceSelectorMenu({
  open,
  anchorEl,
  workspaceSearchValue,
  setWorkspaceSearchValue,
  filteredWorkspaceOptions,
  selectedWorkspaceId,
  activateWorkspace,
  setWorkspaceMenuAnchorEl,
  resolveWorkspaceIconColor,
  primaryWorkspaceId,
  t,
}: WorkspaceSelectorMenuProps) {
  return (
    <Menu
      open={open}
      anchorEl={anchorEl}
      onClose={() => {
        setWorkspaceMenuAnchorEl(null);
        setWorkspaceSearchValue("");
      }}
    >
      <MenuSearchField
        placeholder={t("org.menu.search.workspace")}
        value={workspaceSearchValue}
        onChange={setWorkspaceSearchValue}
      />
      {filteredWorkspaceOptions.map((workspace) => (
        <MenuItem
          key={workspace.id}
          selected={workspace.id === selectedWorkspaceId}
          onClick={() => {
            activateWorkspace(workspace);
            setWorkspaceMenuAnchorEl(null);
            setWorkspaceSearchValue("");
          }}
        >
          <Box
            component="span"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              mr: 1,
              color: resolveWorkspaceIconColor(workspace.id),
            }}
          >
            {renderWorkspaceKindIcon(workspace, workspace.id === primaryWorkspaceId, 14)}
          </Box>
          <Typography variant="body2" noWrap>
            {workspaceName(workspace)}
          </Typography>
        </MenuItem>
      ))}
    </Menu>
  );
}
