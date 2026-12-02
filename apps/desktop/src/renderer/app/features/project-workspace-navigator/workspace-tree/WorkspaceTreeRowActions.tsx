import { Box, IconButton, Tooltip } from "@mui/material";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { GitChangeTotals } from "@renderer/ui/git/GitChangeTotals";
import { useTranslation } from "react-i18next";
import { LuArchive, LuEllipsis, LuPlus } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";
import { openCreateWorkspace, openNavigatorOverlay } from "../navigatorOverlayStore";
import type { TreeProject, TreeWorkspace } from "./types";

/** A workspace row's change totals, replaced by its close button on hover. */
export function WorkspaceRowActions({ workspace }: { workspace: TreeWorkspace }) {
  const { t } = useTranslation();
  const { id: workspaceId, additions = 0, deletions = 0 } = workspace;

  return (
    <Box sx={{ ml: "auto", minWidth: 84, position: "relative", display: "flex", justifyContent: "flex-end" }}>
      {additions > 0 || deletions > 0 ? (
        <GitChangeTotals
          className="workspace-change-totals"
          testId={`workspace-change-totals-${workspaceId}`}
          additions={additions}
          deletions={deletions}
          sx={{ justifyContent: "flex-end", width: "100%", flexShrink: 0 }}
        />
      ) : null}
      {workspace.kind === "local" || workspace.isLocalFolder ? null : (
        <Box
          className="workspace-actions"
          data-testid={`workspace-actions-${workspaceId}`}
          sx={{
            position: "absolute",
            right: 0,
            top: "50%",
            transform: "translateY(-50%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 0,
          }}
        >
          <Tooltip title={t("workspace.actions.delete")}>
            <IconButton
              aria-label={t("workspace.actions.delete")}
              onClick={(event) => {
                event.stopPropagation();
                openNavigatorOverlay({ kind: "deleteWorkspace", workspaceId });
              }}
              sx={{ width: 24, height: 24 }}
            >
              <LuArchive size={13} />
            </IconButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );
}

/** A project row's create-workspace and menu buttons. */
export function ProjectRowActions({ project }: { project: TreeProject }) {
  const { t } = useTranslation();
  if (project.isLocalFolderGroup) return null;

  const projectId = project.id;
  const canCreateWorkspace = project.supportsGitFeatures !== false;
  const addLabel = t("workspace.actions.add");
  const shortcut = getShortcutDisplayLabelById("create-workspace", getRendererPlatform());

  return (
    <>
      {canCreateWorkspace ? (
        <Tooltip title={shortcut ? t("layout.toggleWithShortcut", { label: addLabel, shortcut }) : addLabel}>
          <IconButton
            className="project-actions"
            aria-label={addLabel}
            onClick={(event) => {
              event.stopPropagation();
              workspaceSelectionStore.getState().activateProject({ projectId });
              openCreateWorkspace(projectId);
            }}
            sx={{ ml: "auto" }}
          >
            <LuPlus size={14} />
          </IconButton>
        </Tooltip>
      ) : null}
      <IconButton
        className="project-actions"
        aria-label={t("project.actions.menu")}
        onClick={(event) => {
          event.stopPropagation();
          workspaceSelectionStore.getState().activateProject({ projectId });
          openNavigatorOverlay({ kind: "projectMenu", projectId, anchor: { anchorEl: event.currentTarget } });
        }}
        // With no add-workspace button (non-git projects) the auto margin
        // moves here so the actions stay pinned to the row's right edge.
        sx={canCreateWorkspace ? undefined : { ml: "auto" }}
      >
        <LuEllipsis size={14} />
      </IconButton>
    </>
  );
}
