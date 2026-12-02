import { Box } from "@mui/material";
import { useWorkspacePaneVisibilityContext } from "@renderer/app/contracts/paneVisibility";
import { layoutStore } from "@renderer/app/state/layoutStore";
import { ColumnSeparator } from "@renderer/ui/common/ColumnSeparator";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { RightPaneTabBar } from "./RightPaneTabBar";
import { RightPaneView } from "./RightPaneView";

const RIGHT_MIN_WIDTH = 280;
const RIGHT_MAX_WIDTH = 800;

type MainPaneRightAreaProps = {
  selectedWorkspaceId: string;
  gitCapable: boolean;
  isErrorWorkspace: boolean;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Renders and resizes the workspace right pane and its registered tabs. */
export function MainPaneRightArea({ selectedWorkspaceId, gitCapable, isErrorWorkspace }: MainPaneRightAreaProps) {
  const { t } = useTranslation();
  const { rightCollapsed } = useWorkspacePaneVisibilityContext();
  const rightWidth = layoutStore((state) => state.rightWidth);
  const rightDragRef = useRef({ startX: 0, startWidth: 0 });
  const resizeRightStart = useCallback(
    (clientXStart: number) => {
      if (rightCollapsed) return;
      rightDragRef.current = { startX: clientXStart, startWidth: rightWidth };
    },
    [rightCollapsed, rightWidth],
  );
  const resizeRightMove = useCallback((clientX: number) => {
    const { startX, startWidth } = rightDragRef.current;
    layoutStore.getState().setRightPaneWidth(clamp(startWidth + startX - clientX, RIGHT_MIN_WIDTH, RIGHT_MAX_WIDTH));
  }, []);

  return (
    <>
      <Box sx={{ display: rightCollapsed || isErrorWorkspace ? "none" : "block" }}>
        <ColumnSeparator
          orientation="horizontal"
          ariaLabel={t("layout.resize.right")}
          onResizeStart={resizeRightStart}
          onResizeMove={resizeRightMove}
        />
      </Box>
      <Box
        sx={{
          display: rightCollapsed || isErrorWorkspace ? "none" : undefined,
          width: rightWidth,
          minWidth: RIGHT_MIN_WIDTH,
          height: "100%",
          overflow: "hidden",
        }}
      >
        <RightPaneView />
      </Box>
      {isErrorWorkspace ? null : <RightPaneTabBar workspaceId={selectedWorkspaceId} gitCapable={gitCapable} />}
    </>
  );
}
