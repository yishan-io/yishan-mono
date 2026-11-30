import { useMediaQuery, useTheme } from "@mui/material";
import type { WorkspacePaneVisibilityValue } from "@renderer/app/contracts/paneVisibility";
import { useMemo } from "react";
import { layoutStore } from "../../state/layoutStore";

/**
 * Computes workspace pane collapsed/expanded state from breakpoints and manual
 * toggles, for the selected workspace (the caller passes it in). This hook
 * adds the MUI breakpoint logic and the toggle actions (React/UI-local).
 */
export function useWorkspacePaneVisibility(selectedWorkspaceId: string): WorkspacePaneVisibilityValue {
  const theme = useTheme();
  const leftCollapsedByBreakpoint = useMediaQuery(theme.breakpoints.down("md"));
  const rightCollapsedByBreakpoint = useMediaQuery(theme.breakpoints.down("lg"));
  const leftHidden = layoutStore((state) => state.isLeftPaneManuallyHidden);
  const rightHiddenByWorkspaceId = layoutStore((state) => state.isRightPaneHiddenByWorkspaceId);
  const isLeftPaneManuallyHidden = leftHidden;
  const isRightPaneManuallyHidden = rightHiddenByWorkspaceId[selectedWorkspaceId] ?? true;

  return useMemo(() => {
    const leftCollapsed = leftCollapsedByBreakpoint || isLeftPaneManuallyHidden;
    const rightCollapsed = rightCollapsedByBreakpoint || isRightPaneManuallyHidden;

    return {
      leftCollapsed,
      rightCollapsed,
      onToggleLeftPane: leftCollapsedByBreakpoint
        ? undefined
        : () => {
            layoutStore.getState().setIsLeftPaneManuallyHidden(!isLeftPaneManuallyHidden);
          },
      showLeftPane: leftCollapsedByBreakpoint
        ? undefined
        : () => {
            layoutStore.getState().setIsLeftPaneManuallyHidden(false);
          },
      onToggleRightPane: rightCollapsedByBreakpoint
        ? undefined
        : () => {
            layoutStore.getState().setIsRightPaneHidden(selectedWorkspaceId, !isRightPaneManuallyHidden);
          },
      showRightPane: rightCollapsedByBreakpoint
        ? undefined
        : () => {
            layoutStore.getState().setIsRightPaneHidden(selectedWorkspaceId, false);
          },
    };
  }, [
    isLeftPaneManuallyHidden,
    isRightPaneManuallyHidden,
    leftCollapsedByBreakpoint,
    rightCollapsedByBreakpoint,
    selectedWorkspaceId,
  ]);
}
