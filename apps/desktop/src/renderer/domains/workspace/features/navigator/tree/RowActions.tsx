import { Box, IconButton, Tooltip } from "@mui/material";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { useTranslation } from "react-i18next";
import { LuArchive, LuEllipsis, LuPlus } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../../shortcuts/shortcutDisplay";
import { workspaceStore } from "../../../state/workspaceStore";
import { openCreateWorkspaceFor, openPopup } from "../popups/navigatorPopupStore";
import { selectProjectRow } from "./getRowHandlers";
import type { RenderGitStatus, TreeProject, TreeWorkspace } from "./types";

/** A workspace row's git status (pull request mark, change totals), replaced by its close button on hover. */
export function WorkspaceRowActions({
  workspace,
  renderGitStatus,
}: {
  workspace: TreeWorkspace;
  renderGitStatus: RenderGitStatus;
}) {
  const { t } = useTranslation();
  const workspaceId = workspace.id;

  const hasActions = workspace.kind !== "local";

  return (
    <Box
      sx={{
        ml: "auto",
        flexShrink: 0,
        minWidth: hasActions ? 24 : 0,
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
      }}
    >
      <Box className="workspace-change-totals" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        {renderGitStatus(workspaceId)}
      </Box>
      {hasActions ? (
        <Box
          className="workspace-actions"
          data-testid={`workspace-actions-${workspaceId}`}
          sx={{
            position: "absolute",
            right: 0,
            top: "50%",
            transform: "translateY(-50%)",
            display: "flex",
            gap: ICON_BUTTON_GAP,
          }}
        >
          <Tooltip title={t("workspace.actions.delete")}>
            <IconButton
              size="xs"
              aria-label={t("workspace.actions.delete")}
              onClick={(event) => {
                event.stopPropagation();
                openPopup({ kind: "deleteWorkspace", workspaceId });
              }}
            >
              <LuArchive size={14} />
            </IconButton>
          </Tooltip>
        </Box>
      ) : null}
    </Box>
  );
}

/** A project row's create-workspace and menu buttons; a folder project has no more workspaces to create. */
export function ProjectRowActions({ project }: { project: TreeProject }) {
  const { t } = useTranslation();
  const projectId = project.id;
  const menuButton = (
    <IconButton
      className="project-actions"
      size="xs"
      aria-label={t("project.actions.menu")}
      onClick={(event) => {
        event.stopPropagation();
        selectProjectRow(project);
        openPopup({ kind: "projectMenu", projectId, anchor: { anchorEl: event.currentTarget } });
      }}
      sx={project.folderWorkspace ? { ml: "auto" } : undefined}
    >
      <LuEllipsis size={14} />
    </IconButton>
  );
  if (project.folderWorkspace) return menuButton;

  const addLabel = t("workspace.actions.add");
  const shortcut = getShortcutDisplayLabelById("create-workspace", getRendererPlatform());

  return (
    <>
      <Tooltip title={shortcut ? t("layout.toggleWithShortcut", { label: addLabel, shortcut }) : addLabel}>
        <IconButton
          className="project-actions"
          aria-label={addLabel}
          onClick={(event) => {
            event.stopPropagation();
            workspaceStore.getState().activateProject({ projectId });
            openCreateWorkspaceFor(projectId);
          }}
          size="xs"
          sx={{ ml: "auto" }}
        >
          <LuPlus size={14} />
        </IconButton>
      </Tooltip>
      {menuButton}
    </>
  );
}
