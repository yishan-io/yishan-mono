import { useMediaQuery, useTheme } from "@mui/material";
import type { WorkspacePaneVisibilityValue } from "@renderer/app/contracts/paneVisibility";
import { useMemo } from "react";
import { layoutStore, selectIsRightPaneHidden } from "../../state/layoutStore";
import { showRightPane, toggleLeftPaneVisibility, toggleRightPaneVisibility } from "./sidePanes";

function showLeftPane(): void {
  layoutStore.getState().setIsLeftPaneManuallyHidden(false);
}

/**
 * Computes which side panes are collapsed, from the breakpoints and the user's
 * toggles for the selected workspace (the caller passes it in). A pane the
 * window is too narrow for cannot be toggled.
 */
export function useWorkspacePaneVisibility(selectedWorkspaceId: string): WorkspacePaneVisibilityValue {
  const theme = useTheme();
  const leftTooNarrow = useMediaQuery(theme.breakpoints.down("md"));
  const rightTooNarrow = useMediaQuery(theme.breakpoints.down("lg"));
  const leftHidden = layoutStore((state) => state.isLeftPaneManuallyHidden);
  const rightHidden = layoutStore((state) => selectIsRightPaneHidden(state, selectedWorkspaceId));

  return useMemo(
    () => ({
      leftCollapsed: leftTooNarrow || leftHidden,
      rightCollapsed: rightTooNarrow || rightHidden,
      onToggleLeftPane: leftTooNarrow ? undefined : toggleLeftPaneVisibility,
      showLeftPane: leftTooNarrow ? undefined : showLeftPane,
      onToggleRightPane: rightTooNarrow ? undefined : toggleRightPaneVisibility,
      showRightPane: rightTooNarrow ? undefined : showRightPane,
    }),
    [leftHidden, leftTooNarrow, rightHidden, rightTooNarrow],
  );
}
