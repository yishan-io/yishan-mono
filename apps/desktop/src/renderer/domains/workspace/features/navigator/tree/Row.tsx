import { Box, IconButton, Tooltip } from "@mui/material";
import { SIDEBAR_INDENT, SIDEBAR_ITEM_HEIGHT, sidebarItemSx } from "@renderer/ui/common/sidebarItem";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuTriangleAlert } from "react-icons/lu";
import { workspaceStore } from "../../../state/workspaceStore";
import { ProjectRowActions, WorkspaceRowActions } from "./RowActions";
import { ProjectRowIcon, WorkspaceRowIcon, WorkspaceRowStatus } from "./RowIcon";
import { getRowHandlers } from "./getRowHandlers";
import type { OnFold, RenderChangeTotals, TreeRow } from "./types";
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
  renderChangeTotals: RenderChangeTotals;
};

/** One project or workspace row of the tree. */
export function Row({ row, onFold, dragProps, renderChangeTotals }: Props) {
  const { t } = useTranslation();
  const isSelected = workspaceStore((state) =>
    row.kind === "workspace"
      ? state.activeWorkspaceId === row.workspace.id
      : !state.activeWorkspaceId && state.activeProjectId === row.project.id,
  );
  const workspace = row.kind === "workspace" ? row.workspace : null;
  const isExpanded = row.hasChildren && row.isExpanded;
  const isBroken = workspace?.lifecycleState === "error";

  return (
    <Box
      data-testid={workspace ? `workspace-row-${workspace.id}` : undefined}
      role="treeitem"
      aria-expanded={workspace ? undefined : isExpanded}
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
      {workspace && isBroken ? (
        <Tooltip
          title={t(
            workspace.health === "not-worktree" ? "workspace.error.rowNotWorktree" : "workspace.error.rowMissing",
          )}
        >
          <Box
            component="span"
            data-testid={`workspace-error-badge-${workspace.id}`}
            sx={{ display: "inline-flex", color: "error.main" }}
          >
            <LuTriangleAlert size={14} />
          </Box>
        </Tooltip>
      ) : null}
      {row.kind === "project" ? (
        <ProjectRowActions project={row.project} />
      ) : (
        <>
          <WorkspaceRowActions workspace={row.workspace} renderChangeTotals={renderChangeTotals} />
          <WorkspaceRowStatus workspace={row.workspace} />
        </>
      )}
    </Box>
  );
}
