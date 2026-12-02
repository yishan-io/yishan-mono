import { Box } from "@mui/material";
import { memo, useRef } from "react";
import { findTabKind } from "../../registry/tabKinds";
import type { Tab } from "../../state/tabs";
import { useIsDraggingTab } from "./dragStore";
import { focusPane } from "./paneActions";
import { type PaneRect, type TabPlacement, arePaneRectsEqual } from "./usePlacements";

type Props = {
  tab: Tab;
  placement: TabPlacement | undefined;
  isWorkspaceActive: boolean;
};

const UNPLACED_STYLE = { position: "absolute", left: 0, top: 0, width: 0, height: 0, display: "none" } as const;

function hasArea(rect: PaneRect | null): rect is PaneRect {
  return rect !== null && rect.width > 1 && rect.height > 1;
}

function TabSurfaceContent({ tab, placement, isWorkspaceActive }: Props) {
  const isDragging = useIsDraggingTab();
  const lastRectRef = useRef<PaneRect | null>(null);
  const measured = placement?.rect ?? null;
  if (hasArea(measured)) lastRectRef.current = measured;

  const kind = findTabKind(tab.kind);
  const rect = measured ?? lastRectRef.current;
  const isSelected = placement?.selected ?? false;
  const visible = isWorkspaceActive && isSelected && hasArea(rect) && !isDragging;
  // Kept content stays laid out while hidden; other content leaves the layout.
  const hiddenStyle = kind?.keepMounted
    ? { display: "flex", visibility: visible ? "visible" : "hidden" }
    : { display: visible ? "flex" : "none" };

  return (
    <Box
      sx={{
        ...(rect ? { position: "fixed", ...rect, ...hiddenStyle } : UNPLACED_STYLE),
        flexDirection: "column",
        pointerEvents: visible ? "auto" : "none",
      }}
      onMouseDown={() => {
        if (placement && !placement.activePane) focusPane(tab.workspaceId, placement.paneId);
      }}
    >
      {kind?.render(tab.id, { focusRequestKey: 0, active: kind.keepMounted ? visible : isSelected })}
    </Box>
  );
}

function arePlacementsEqual(left: TabPlacement | undefined, right: TabPlacement | undefined): boolean {
  if (!left || !right) return left === right;
  return (
    left.paneId === right.paneId &&
    left.selected === right.selected &&
    left.activePane === right.activePane &&
    arePaneRectsEqual(left.rect, right.rect)
  );
}

/** The content of one tab, placed over its pane; a change to another tab or to this tab's title does not render it. */
export const TabSurface = memo(
  TabSurfaceContent,
  (previous, next) =>
    previous.tab.id === next.tab.id &&
    previous.tab.kind === next.tab.kind &&
    previous.tab.workspaceId === next.tab.workspaceId &&
    previous.isWorkspaceActive === next.isWorkspaceActive &&
    arePlacementsEqual(previous.placement, next.placement),
);
