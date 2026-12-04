import { Box } from "@mui/material";
import { createPortal } from "react-dom";
import { getOrCreateRuntimeRoot } from "../../../ui/runtimeLayer/runtimeRoot";
import { useIsDraggingTab } from "../state/dragStore";
import type { Tab } from "../state/tab-list";
import { TabSurface } from "./TabSurface";
import type { TabPlacement } from "./usePlacements";

type Props = {
  tabs: Tab[];
  placements: Map<string, TabPlacement>;
  isActive: boolean;
};

/** The tab contents of one workspace, placed over the panes from a layer that moving a tab does not remount. */
export function TabSurfaces({ tabs, placements, isActive }: Props) {
  const isDragging = useIsDraggingTab();

  return createPortal(
    <Box
      sx={{
        position: "fixed",
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        pointerEvents: "none",
        opacity: isDragging ? 0.28 : 1,
        transition: "opacity 120ms ease-out",
      }}
    >
      {tabs.map((tab) => (
        <TabSurface key={tab.id} tab={tab} placement={placements.get(tab.id)} isWorkspaceActive={isActive} />
      ))}
    </Box>,
    getOrCreateRuntimeRoot(),
  );
}
