import { Box, IconButton, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuTriangleAlert } from "react-icons/lu";
import { workspaceStore } from "../../../state/workspaceStore";
import { ProjectRowActions, WorkspaceRowActions } from "./RowActions";
import { ProjectRowIcon, WorkspaceRowIcon } from "./RowIcon";
import { getRowHandlers } from "./getRowHandlers";
import type { OnFold, RenderChangeTotals, TreeRow } from "./types";
import type { RowDragProps } from "./useRowDrag";

export const TREE_ROW_HEIGHT = 30;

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
      sx={{
        height: TREE_ROW_HEIGHT,
        display: "flex",
        alignItems: "center",
        pl: row.depth * 1.25 + 1,
        pr: 1,
        borderRadius: 1,
        cursor: "pointer",
        userSelect: "none",
        bgcolor: isSelected ? "action.selected" : "transparent",
        "&:hover": {
          bgcolor: isSelected ? "action.selected" : "action.hover",
        },
        "& .project-actions": {
          opacity: 0,
          pointerEvents: "none",
          transition: "opacity 0.15s ease",
        },
        "&:hover .project-actions, &:focus-within .project-actions": {
          opacity: 1,
          pointerEvents: "auto",
        },
        "& .workspace-actions": {
          opacity: 0,
          pointerEvents: "none",
          transition: "opacity 0.15s ease",
        },
        "& .workspace-change-totals": {
          opacity: 1,
          transition: "opacity 0.15s ease",
        },
        "&:hover .workspace-actions, &:focus-within .workspace-actions": {
          opacity: 1,
          pointerEvents: "auto",
        },
        "&:hover .workspace-change-totals, &:focus-within .workspace-change-totals": {
          opacity: 0,
          pointerEvents: "none",
        },
      }}
    >
      {row.hasChildren ? (
        <IconButton
          aria-label={t(isExpanded ? "project.actions.collapse" : "project.actions.expand")}
          onClick={(event) => {
            event.stopPropagation();
            if (row.kind === "project") onFold(row.project.id, isExpanded);
          }}
          sx={{
            width: 24,
            height: 24,
            color: "text.secondary",
            transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
          }}
        >
          <LuChevronRight />
        </IconButton>
      ) : (
        <Box sx={{ width: 20, height: 20, mr: 0.5 }} />
      )}
      {row.kind === "project" ? (
        <ProjectRowIcon project={row.project} isExpanded={isExpanded} />
      ) : (
        <WorkspaceRowIcon workspace={row.workspace} />
      )}
      <Box
        component="span"
        data-testid={workspace ? `workspace-name-${workspace.id}` : undefined}
        className={workspace ? "MuiTypography-noWrap" : undefined}
        sx={{
          ml: 0.75,
          typography: "body2",
          fontSize: workspace ? undefined : 14,
          color: isBroken ? "error.main" : "text.primary",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {row.kind === "workspace" ? row.workspace.name : row.project.name}
      </Box>
      {workspace && isBroken ? (
        <Tooltip
          title={t(
            workspace.health === "not-worktree" ? "workspace.error.rowNotWorktree" : "workspace.error.rowMissing",
          )}
        >
          <Box
            component="span"
            data-testid={`workspace-error-badge-${workspace.id}`}
            sx={{ ml: 0.5, display: "inline-flex", color: "error.main" }}
          >
            <LuTriangleAlert size={14} />
          </Box>
        </Tooltip>
      ) : null}
      {row.kind === "project" ? (
        <ProjectRowActions project={row.project} />
      ) : (
        <WorkspaceRowActions workspace={row.workspace} renderChangeTotals={renderChangeTotals} />
      )}
    </Box>
  );
}
