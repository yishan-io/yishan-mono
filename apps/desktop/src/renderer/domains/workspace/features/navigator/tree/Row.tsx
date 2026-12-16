import { Box, IconButton, Tooltip } from "@mui/material";
import { SIDEBAR_INDENT, SIDEBAR_ITEM_HEIGHT, sidebarItemSx } from "@renderer/ui/common/sidebarItem";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuTriangleAlert } from "react-icons/lu";
import { workspaceStore } from "../../../state/workspaceStore";
import { getRowHandlers } from "./getRowHandlers";
import { ProjectRowActions, WorkspaceRowActions } from "./RowActions";
import { ProjectRowIcon, WorkspaceRowIcon } from "./RowIcon";
import type { OnFold, RenderGitStatus, TreeRow } from "./types";
import type { RowDragProps } from "./useRowDrag";

export const TREE_ROW_HEIGHT = SIDEBAR_ITEM_HEIGHT;

/** Row actions show on hover or focus; a workspace's change totals give way to them. */
const HOVER_REVEAL_SX = {
  "& .project-actions, & .workspace-actions": {
    opacity: 0,
    pointerEvents: "none",
    transition: "opacity 0.15s ease",
  },
  "& .workspace-change-totals": { opacity: 1, transition: "opacity 0.15s ease" },
  "&:hover .project-actions, &:focus-within .project-actions, &:hover .workspace-actions, &:focus-within .workspace-actions":
    { opacity: 1, pointerEvents: "auto" },
  "&:hover .workspace-change-totals, &:focus-within .workspace-change-totals": { opacity: 0, pointerEvents: "none" },
} as const;

type Props = {
  row: TreeRow;
  onFold: OnFold;
  dragProps: RowDragProps;
  renderGitStatus: RenderGitStatus;
};

/** One project or workspace row of the tree. */
export function Row({ row, onFold, dragProps, renderGitStatus }: Props) {
  const { t } = useTranslation();
  const workspace = row.kind === "workspace" ? row.workspace : null;
  // A folder project's row stands for its one workspace: it is selected with it and shows its error.
  const shownWorkspace = workspace ?? (row.kind === "project" ? row.project.folderWorkspace : undefined);
  const projectId = row.kind === "project" ? row.project.id : "";
  const isSelected = workspaceStore((state) =>
    shownWorkspace
      ? state.activeWorkspaceId === shownWorkspace.id
      : !state.activeWorkspaceId && state.activeProjectId === projectId,
  );
  const isExpanded = row.hasChildren && row.isExpanded;
  const isBroken = shownWorkspace?.lifecycleState === "error";

  return (
    <Box
      data-testid={workspace ? `workspace-row-${workspace.id}` : `project-row-${projectId}`}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={row.hasChildren ? isExpanded : undefined}
      {...dragProps}
      {...getRowHandlers(row, onFold)}
      sx={{ ...sidebarItemSx(isSelected), ...HOVER_REVEAL_SX, pl: 1 + row.depth * SIDEBAR_INDENT }}
    >
      {row.kind === "project" ? (
        <ProjectRowIcon project={row.project} />
      ) : (
        <WorkspaceRowIcon workspace={row.workspace} />
      )}
      <Box
        component="span"
        data-testid={workspace ? `workspace-name-${workspace.id}` : undefined}
        className={workspace ? "MuiTypography-noWrap" : undefined}
        sx={{
          minWidth: 0,
          fontWeight: workspace ? undefined : 500,
          color: isBroken ? "error.main" : undefined,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {row.kind === "workspace" ? row.workspace.name : row.project.name}
      </Box>
      {row.hasChildren ? (
        <IconButton
          size="xs"
          aria-label={t(isExpanded ? "project.actions.collapse" : "project.actions.expand")}
          onClick={(event) => {
            event.stopPropagation();
            if (row.kind === "project") onFold(row.project.id, isExpanded);
          }}
          sx={{ ml: -0.5, color: "text.disabled" }}
        >
          <LuChevronRight
            size={12}
            style={{ transform: isExpanded ? "rotate(90deg)" : undefined, transition: "transform 0.15s ease" }}
          />
        </IconButton>
      ) : null}
      {row.kind === "project" && row.hasChildren && !isExpanded ? (
        <Box
          component="span"
          data-testid={`project-workspace-count-${projectId}`}
          sx={{ color: "text.disabled", typography: "caption" }}
        >
          {row.workspaceCount}
        </Box>
      ) : null}
      {shownWorkspace && isBroken ? (
        <Tooltip
          title={t(
            shownWorkspace.health === "not-worktree" ? "workspace.error.rowNotWorktree" : "workspace.error.rowMissing",
          )}
        >
          <Box
            component="span"
            data-testid={`workspace-error-badge-${shownWorkspace.id}`}
            sx={{ display: "inline-flex", color: "error.main" }}
          >
            <LuTriangleAlert size={14} />
          </Box>
        </Tooltip>
      ) : null}
      {row.kind === "project" ? (
        <ProjectRowActions project={row.project} />
      ) : (
        <WorkspaceRowActions workspace={row.workspace} renderGitStatus={renderGitStatus} />
      )}
    </Box>
  );
}
