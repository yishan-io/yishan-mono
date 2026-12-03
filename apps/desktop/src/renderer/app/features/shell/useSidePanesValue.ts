import { useMediaQuery, useTheme } from "@mui/material";
import type { SidePanes } from "@renderer/app/contracts/sidePanes";
import { useMemo } from "react";
import { layoutStore, selectRightPaneHidden } from "../../state/layoutStore";
import { showRightPane, toggleLeftPane, toggleRightPane } from "./sidePanes";

function showLeftPane(): void {
  layoutStore.getState().setLeftPaneHidden(false);
}

/**
 * Computes which side panes are collapsed, from the breakpoints and the user's
 * toggles for the selected workspace (the caller passes it in). A pane the
 * window is too narrow for cannot be toggled.
 */
export function useSidePanesValue(selectedWorkspaceId: string): SidePanes {
  const theme = useTheme();
  const leftTooNarrow = useMediaQuery(theme.breakpoints.down("md"));
  const rightTooNarrow = useMediaQuery(theme.breakpoints.down("lg"));
  const leftHidden = layoutStore((state) => state.isLeftPaneManuallyHidden);
  const rightHidden = layoutStore((state) => selectRightPaneHidden(state, selectedWorkspaceId));

  return useMemo(
    () => ({
      leftCollapsed: leftTooNarrow || leftHidden,
      rightCollapsed: rightTooNarrow || rightHidden,
      onToggleLeftPane: leftTooNarrow ? undefined : toggleLeftPane,
      showLeftPane: leftTooNarrow ? undefined : showLeftPane,
      onToggleRightPane: rightTooNarrow ? undefined : toggleRightPane,
      showRightPane: rightTooNarrow ? undefined : showRightPane,
    }),
    [leftHidden, leftTooNarrow, rightHidden, rightTooNarrow],
  );
}
