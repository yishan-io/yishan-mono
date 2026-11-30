import { Box } from "@mui/material";
import type { WorkspaceTabPlacement } from "@renderer/app/features/workspace-tabs/useWorkspaceTabPlacements";
import type { Tab } from "@renderer/app/state/tabs";
import { memo } from "react";
import type { MutableRefObject } from "react";
import { findTabKind } from "../../registry/tabKinds";

type SurfaceRect = NonNullable<WorkspaceTabPlacement["rect"]>;

type KeptMountedTabSurfaceProps = {
  tab: Tab;
  isWorkspaceActive: boolean;
  isDraggingSplit: boolean;
  isSelected: boolean;
  isInActivePane: boolean;
  rect: WorkspaceTabPlacement["rect"];
  paneId: string;
  lastKnownRectByTabIdRef: MutableRefObject<Record<string, SurfaceRect>>;
  handleFocusPane: (paneId: string) => void;
};

function areRectsEqual(leftRect: WorkspaceTabPlacement["rect"], rightRect: WorkspaceTabPlacement["rect"]): boolean {
  if (!leftRect && !rightRect) {
    return true;
  }

  if (!leftRect || !rightRect) {
    return false;
  }

  return (
    leftRect.left === rightRect.left &&
    leftRect.top === rightRect.top &&
    leftRect.width === rightRect.width &&
    leftRect.height === rightRect.height
  );
}

function KeptMountedTabSurfaceComponent({
  tab,
  isWorkspaceActive,
  isDraggingSplit,
  isSelected,
  isInActivePane,
  rect,
  paneId,
  lastKnownRectByTabIdRef,
  handleFocusPane,
}: KeptMountedTabSurfaceProps) {
  const hasArea = Boolean(rect && rect.width > 1 && rect.height > 1);
  if (hasArea && rect) {
    lastKnownRectByTabIdRef.current[tab.id] = rect;
  }

  const effectiveRect = rect ?? lastKnownRectByTabIdRef.current[tab.id] ?? null;
  const shouldShow =
    isWorkspaceActive && isSelected && Boolean(effectiveRect && effectiveRect.width > 1 && effectiveRect.height > 1);

  const style = effectiveRect
    ? {
        position: "fixed" as const,
        left: effectiveRect.left,
        top: effectiveRect.top,
        width: effectiveRect.width,
        height: effectiveRect.height,
        display: "flex",
        visibility: shouldShow && !isDraggingSplit ? "visible" : "hidden",
        flexDirection: "column" as const,
        pointerEvents: shouldShow && !isDraggingSplit ? "auto" : "none",
      }
    : {
        position: "absolute" as const,
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        display: "none",
        visibility: "hidden",
        flexDirection: "column" as const,
        pointerEvents: "none",
      };

  return (
    <Box
      sx={style}
      onMouseDown={() => {
        if (!isInActivePane) {
          handleFocusPane(paneId);
        }
      }}
    >
      {findTabKind(tab.kind)?.render(tab.id, { focusRequestKey: 0, active: shouldShow && !isDraggingSplit })}
    </Box>
  );
}

function areEqual(previousProps: KeptMountedTabSurfaceProps, nextProps: KeptMountedTabSurfaceProps): boolean {
  return (
    previousProps.tab.id === nextProps.tab.id &&
    previousProps.tab.kind === nextProps.tab.kind &&
    previousProps.tab.workspaceId === nextProps.tab.workspaceId &&
    previousProps.isWorkspaceActive === nextProps.isWorkspaceActive &&
    previousProps.isDraggingSplit === nextProps.isDraggingSplit &&
    previousProps.isSelected === nextProps.isSelected &&
    previousProps.isInActivePane === nextProps.isInActivePane &&
    previousProps.paneId === nextProps.paneId &&
    areRectsEqual(previousProps.rect, nextProps.rect)
  );
}

/**
 * Memoized portal surface for one tab whose kind keeps its content mounted while hidden (an agent
 * chat attaches to its process when it mounts), so unrelated tab switches do not re-render it.
 */
export const KeptMountedTabSurface = memo(KeptMountedTabSurfaceComponent, areEqual);
