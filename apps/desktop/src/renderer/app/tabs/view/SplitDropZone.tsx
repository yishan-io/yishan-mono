import { Box } from "@mui/material";
import { type DragEvent, type ReactNode, useState } from "react";
import { type SplitDropRegion, dropTabOnPane } from "../paneActions";
import { dragStore, useIsDraggingTab } from "../state/dragStore";

type Props = { workspaceId: string; paneId: string; children: ReactNode };

/** Resolves which region the cursor is in based on position within the element. */
function resolveRegion(event: DragEvent, element: HTMLElement): SplitDropRegion {
  const rect = element.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;

  const edgeThreshold = 0.3;

  if (x < edgeThreshold) return "left";
  if (x > 1 - edgeThreshold) return "right";
  if (y < edgeThreshold) return "top";
  if (y > 1 - edgeThreshold) return "bottom";
  return "center";
}

const regionHighlightSx: Record<SplitDropRegion, object> = {
  left: { left: 0, top: 0, bottom: 0, width: "50%" },
  right: { right: 0, top: 0, bottom: 0, width: "50%" },
  top: { left: 0, right: 0, top: 0, height: "50%" },
  bottom: { left: 0, right: 0, bottom: 0, height: "50%" },
  center: { left: 0, right: 0, top: 0, bottom: 0 },
};

/** Wraps the content of a pane; while a tab is dragged, dropping it on an edge splits the pane and on the center moves it here. */
export function SplitDropZone({ workspaceId, paneId, children }: Props) {
  const active = useIsDraggingTab();
  const [activeRegion, setActiveRegion] = useState<SplitDropRegion | null>(null);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!active) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setActiveRegion(resolveRegion(event, event.currentTarget));
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    const { draggedTabId } = dragStore.getState();
    if (!draggedTabId) return;
    event.preventDefault();
    event.stopPropagation();
    dropTabOnPane(workspaceId, paneId, draggedTabId, resolveRegion(event, event.currentTarget));
    setActiveRegion(null);
  };

  return (
    <Box
      data-testid={`split-drop-zone-${paneId}`}
      sx={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}
      onDragOver={handleDragOver}
      onDragLeave={() => setActiveRegion(null)}
      onDrop={handleDrop}
    >
      {children}
      {active && activeRegion && (
        <Box
          data-testid={`split-drop-highlight-${activeRegion}`}
          sx={{
            position: "absolute",
            pointerEvents: "none",
            zIndex: 10,
            bgcolor: "primary.main",
            opacity: 0.12,
            transition: "all 120ms ease",
            borderRadius: 0,
            ...regionHighlightSx[activeRegion],
          }}
        />
      )}
    </Box>
  );
}
