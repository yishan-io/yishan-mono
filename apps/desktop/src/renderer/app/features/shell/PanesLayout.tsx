import { Box } from "@mui/material";
import { useSidePanes } from "@renderer/app/contracts/sidePanes";
import { TabsProvider } from "@renderer/app/contracts/tabs";
import { SplitPaneLayout } from "@renderer/ui/common/SplitPaneLayout";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { layoutStore } from "../../state/layoutStore";
import { tabsApi } from "../../tabs/tabsApi";
import { OverlayPanel } from "./OverlayPanel";
import { LeftPane } from "./left-pane/LeftPane";
import { MainPane } from "./main-pane/MainPane";

const LEFT_MIN_WIDTH = 240;
const MAIN_MIN_WIDTH = 520;
const SEPARATOR_PX = 16;

/** The resizable left pane beside the main pane and the page open over it. */
export function PanesLayout() {
  const { t } = useTranslation();
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ startX: 0, startWidth: 0 });
  const [containerWidth, setContainerWidth] = useState(1400);
  const { leftCollapsed, onToggleLeftPane } = useSidePanes();
  const savedLeftWidth = layoutStore((state) => state.leftWidth);

  useEffect(() => {
    if (!layoutRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(layoutRef.current);
    return () => observer.disconnect();
  }, []);

  const maxLeftWidth = Math.max(LEFT_MIN_WIDTH, containerWidth - SEPARATOR_PX - MAIN_MIN_WIDTH);
  const clampLeftWidth = (width: number) => Math.min(Math.max(width, LEFT_MIN_WIDTH), maxLeftWidth);
  const leftWidth = clampLeftWidth(savedLeftWidth);

  const startResize = (clientX: number) => {
    dragRef.current = { startX: clientX, startWidth: leftWidth };
  };

  const resize = (clientX: number) => {
    const { startX, startWidth } = dragRef.current;
    layoutStore.getState().setLeftPaneWidth(clampLeftWidth(startWidth + clientX - startX));
  };

  return (
    <SplitPaneLayout
      layoutRef={layoutRef}
      position="left"
      collapsed={leftCollapsed}
      resizeLabel={t("layout.resize.left")}
      onResizeStart={startResize}
      onResizeMove={resize}
      sideContent={
        <Box sx={{ width: leftWidth, minWidth: leftWidth, height: "100%" }}>
          <LeftPane onToggleLeftPane={onToggleLeftPane} />
        </Box>
      }
    >
      <Box sx={{ position: "relative", width: "100%", height: "100%", minWidth: 0 }}>
        <TabsProvider value={tabsApi}>
          <MainPane />
        </TabsProvider>
        <OverlayPanel />
      </Box>
    </SplitPaneLayout>
  );
}
