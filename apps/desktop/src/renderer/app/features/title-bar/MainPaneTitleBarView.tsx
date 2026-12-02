import { Box, Button, Tooltip, Typography } from "@mui/material";
import { resolveWorkspaceNotificationTone } from "@renderer/app/selectors";

import { resolveWorkspaceNotificationColor } from "@renderer/ui/notification/workspaceNotificationTone";

import { useWorkspacePaneVisibilityContext } from "@renderer/app/contracts/paneVisibility";
import { chatStore } from "@renderer/domains/agent";
import { useProjects, useVisibleProjectIds } from "@renderer/domains/workspace";
import { filterVisibleProjects } from "@renderer/domains/workspace";
import {
  resolveWorkspaceIdForProject,
  resolveWorkspaceProjectId,
  useWorkspaces,
  workspaceName,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuPanelLeft, LuPlay } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { DaemonVersionWarningControl } from "../launch/DaemonVersionWarningControl";
import { WorkspacePortsMenuControl } from "../main-workspace-shell/WorkspacePortsMenuControl";
import { AddProjectCommandDialog } from "./AddProjectCommandDialog";
import { ProjectCommandsMenu } from "./ProjectCommandsMenu";
import { renderWorkspaceKindIcon, resolvePrimaryWorkspaceId } from "./mainPaneTitleBar";
import { RepoSelectorMenu, WorkspaceSelectorMenu } from "./mainPaneTitleBarMenus";
import { useAddProjectCommand } from "./useAddProjectCommand";
import { useFullscreenDisplayMode } from "./useFullscreenDisplayMode";

/** Renders the main pane title bar with repo/workspace selectors and pane toggle controls. */
export function MainPaneTitleBarView() {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useWorkspacePaneVisibilityContext();
  const projects = useProjects();
  const displayProjectIds = useVisibleProjectIds() ?? [];
  const workspaces = useWorkspaces();
  const selectedProjectId = workspaceSelectionStore((state) => state.activeProjectId);
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const workspaceAgentStatusByWorkspaceId = chatStore((state) => state.workspaceAgentStatusByWorkspaceId);
  const workspaceUnreadToneByWorkspaceId = chatStore((state) => state.workspaceUnreadToneByWorkspaceId);
  const selectedRepo = projects.find((project) => project.id === selectedProjectId);
  const selectedWorkspace = workspaces.find((workspace) => workspace.id === selectedWorkspaceId);
  const isLocalFolderSelected = isFolderWorkspace(selectedWorkspace) || selectedProjectId === LOCAL_FOLDER_PROJECT_ID;
  const localFolderWorkspaces = workspaces.filter((workspace) => isFolderWorkspace(workspace));
  const workspacesForSelectedRepo = isLocalFolderSelected
    ? localFolderWorkspaces
    : workspaces.filter((workspace) => workspace.projectId === selectedRepo?.id);
  const primaryWorkspaceId = resolvePrimaryWorkspaceId(selectedRepo, workspacesForSelectedRepo);
  const rendererPlatform = getRendererPlatform();
  const toggleLeftShortcutLabel = getShortcutDisplayLabelById("toggle-left-pane", rendererPlatform);
  const toggleLeftTooltipLabel = toggleLeftShortcutLabel
    ? t("layout.toggleWithShortcut", {
        label: t("layout.toggleLeftSidebar"),
        shortcut: toggleLeftShortcutLabel,
      })
    : t("layout.toggleLeftSidebar");
  const isFullscreenDisplayMode = useFullscreenDisplayMode();
  const shouldReserveMacWindowControlsInset =
    rendererPlatform === "darwin" && leftCollapsed && !isFullscreenDisplayMode;
  const [repoMenuAnchorEl, setRepoMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [workspaceMenuAnchorEl, setWorkspaceMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [commandMenuAnchorEl, setCommandMenuAnchorEl] = useState<null | HTMLElement>(null);
  const {
    isAddCommandDialogOpen,
    newCommandNameValue,
    newCommandLineValue,
    isSavingCommand,
    addCommandError,
    isAddCommandDisabled,
    setNewCommandNameValue,
    setNewCommandLineValue,
    openDialog: openAddCommandDialog,
    closeDialog: closeAddCommandDialog,
    handleSaveNewCommand,
  } = useAddProjectCommand(selectedRepo);
  const [repoSearchValue, setRepoSearchValue] = useState("");
  const [workspaceSearchValue, setWorkspaceSearchValue] = useState("");
  const isRepoMenuOpen = Boolean(repoMenuAnchorEl);
  const isWorkspaceMenuOpen = Boolean(workspaceMenuAnchorEl);
  const isCommandMenuOpen = Boolean(commandMenuAnchorEl);
  const projectCommands = (selectedRepo?.commands ?? []).filter(
    (item) => item.name.trim().length > 0 && item.command.trim().length > 0,
  );
  const visibleProjects = filterVisibleProjects(projects, displayProjectIds);
  const filteredRepoOptions = visibleProjects.filter((project) =>
    project.name.toLowerCase().includes(repoSearchValue.trim().toLowerCase()),
  );
  const filteredWorkspaceOptions = workspacesForSelectedRepo.filter((workspace) =>
    workspaceName(workspace).toLowerCase().includes(workspaceSearchValue.trim().toLowerCase()),
  );
  const resolveWorkspaceIconColor = (workspaceId: string) =>
    resolveWorkspaceNotificationColor(
      resolveWorkspaceNotificationTone({
        runtimeStatus: workspaceAgentStatusByWorkspaceId[workspaceId] ?? "idle",
        unreadTone: workspaceUnreadToneByWorkspaceId[workspaceId],
      }),
    );
  return (
    <>
      <PaneHeader showMacInset={shouldReserveMacWindowControlsInset} macInsetTestId="main-pane-macos-controls-inset">
        <Box
          className="electron-webkit-app-region-no-drag"
          sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}
        >
          {leftCollapsed ? (
            <PaneToggleButton
              tooltipLabel={toggleLeftTooltipLabel}
              ariaLabel={t("layout.toggleLeftSidebar")}
              icon={<LuPanelLeft size={16} />}
              onClick={onToggleLeftPane}
            />
          ) : null}
          <Button
            size="small"
            variant="outlined"
            aria-label={t("project.selected")}
            startIcon={renderProjectIcon(selectedRepo?.icon ?? undefined, 14)}
            onClick={(event) => {
              setRepoMenuAnchorEl(event.currentTarget);
              setRepoSearchValue("");
            }}
            sx={{
              color: "text.secondary",
              borderColor: "transparent",
              bgcolor: "transparent",
              maxWidth: 180,
              "&:hover": {
                borderColor: "divider",
                bgcolor: "action.hover",
              },
            }}
          >
            <Typography variant="body2" noWrap>
              {selectedRepo?.name ?? (isLocalFolderSelected ? t("project.list.localFolders") : t("project.unknown"))}
            </Typography>
          </Button>
          <LuChevronRight size={14} />
          <Button
            size="small"
            variant="outlined"
            aria-label={t("workspace.column")}
            data-testid="main-pane-workspace-selector"
            startIcon={
              <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
                {renderWorkspaceKindIcon(selectedWorkspace, selectedWorkspace?.id === primaryWorkspaceId, 14)}
              </Box>
            }
            onClick={(event) => {
              setWorkspaceMenuAnchorEl(event.currentTarget);
              setWorkspaceSearchValue("");
            }}
            sx={{
              color: "text.secondary",
              borderColor: "transparent",
              bgcolor: "transparent",
              maxWidth: 220,
              "&:hover": {
                borderColor: "divider",
                bgcolor: "action.hover",
              },
            }}
          >
            <Typography variant="body2" noWrap>
              {selectedWorkspace ? workspaceName(selectedWorkspace) : t("workspace.emptySelection")}
            </Typography>
          </Button>
        </Box>
        <Box className="electron-webkit-app-region-no-drag" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <Tooltip title={t("project.commands.title")}>
            <span>
              <Button
                size="small"
                variant="outlined"
                aria-label={t("project.commands.runAria")}
                disabled={!selectedRepo}
                onClick={(event) => setCommandMenuAnchorEl(event.currentTarget)}
                sx={{
                  minWidth: 32,
                  px: 0.75,
                  color: "text.secondary",
                  borderColor: "transparent",
                  bgcolor: "transparent",
                  "&:hover": {
                    borderColor: "divider",
                    bgcolor: "action.hover",
                  },
                }}
              >
                <LuPlay size={14} />
              </Button>
            </span>
          </Tooltip>
          <WorkspacePortsMenuControl />
          <DaemonVersionWarningControl />
        </Box>
      </PaneHeader>
      <RepoSelectorMenu
        open={isRepoMenuOpen}
        anchorEl={repoMenuAnchorEl}
        repoSearchValue={repoSearchValue}
        setRepoSearchValue={setRepoSearchValue}
        filteredRepoOptions={filteredRepoOptions}
        localFolderWorkspaces={localFolderWorkspaces}
        isLocalFolderSelected={isLocalFolderSelected}
        selectedProjectId={selectedProjectId}
        activateProject={(projectId) =>
          workspaceSelectionStore
            .getState()
            .activateProject({ projectId, workspaceId: resolveWorkspaceIdForProject(workspaces, projectId) })
        }
        setRepoMenuAnchorEl={setRepoMenuAnchorEl}
        setWorkspaceMenuAnchorEl={setWorkspaceMenuAnchorEl}
        setWorkspaceSearchValue={setWorkspaceSearchValue}
        t={t}
      />
      <ProjectCommandsMenu
        open={isCommandMenuOpen}
        anchorEl={commandMenuAnchorEl}
        onClose={() => setCommandMenuAnchorEl(null)}
        projectCommands={projectCommands}
        selectedWorkspaceId={selectedWorkspaceId}
        terminalTitle={t("terminal.title")}
        onOpenAddDialog={() => {
          setCommandMenuAnchorEl(null);
          openAddCommandDialog();
        }}
      />
      <WorkspaceSelectorMenu
        open={isWorkspaceMenuOpen}
        anchorEl={workspaceMenuAnchorEl}
        workspaceSearchValue={workspaceSearchValue}
        setWorkspaceSearchValue={setWorkspaceSearchValue}
        filteredWorkspaceOptions={filteredWorkspaceOptions}
        selectedWorkspaceId={selectedWorkspaceId}
        activateWorkspace={(workspace) =>
          workspaceSelectionStore
            .getState()
            .activateWorkspace({ workspaceId: workspace.id, projectId: resolveWorkspaceProjectId(workspace) })
        }
        setWorkspaceMenuAnchorEl={setWorkspaceMenuAnchorEl}
        resolveWorkspaceIconColor={resolveWorkspaceIconColor}
        primaryWorkspaceId={primaryWorkspaceId}
        t={t}
      />
      <AddProjectCommandDialog
        open={isAddCommandDialogOpen}
        isSaving={isSavingCommand}
        commandNameValue={newCommandNameValue}
        commandLineValue={newCommandLineValue}
        errorMessage={addCommandError}
        onClose={closeAddCommandDialog}
        onNameChange={setNewCommandNameValue}
        onCommandChange={setNewCommandLineValue}
        onSubmit={() => void handleSaveNewCommand()}
        isSubmitDisabled={isAddCommandDisabled}
        cancelLabel={t("common.actions.cancel")}
      />
    </>
  );
}
