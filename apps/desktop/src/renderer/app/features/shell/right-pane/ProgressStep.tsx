import { Box, Typography } from "@mui/material";
import { RightPaneActionsSlot, type RightPanel } from "@renderer/app/contracts/rightPanels";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StepDot } from "./PanelDots";

/** The rail's width: just past the dots; the steps' text keeps its own inset after it. */
const RAIL_WIDTH_PX = 22;

/** Far enough from the pane's edge not to pass for it. */
const LINE_X_PX = 18;

const DOT_SIZE_PX = 9;

/** The name row's height; the dot sits at its middle. */
const NAME_ROW_PX = 28;

/** Space above the first step. */
const FIRST_TOP_PX = 4;

type Props = {
  panel: RightPanel;
  size: { flex: string; maxHeight?: string };
  /** The first step: the line starts at its dot. */
  first: boolean;
  /** The last step: the line ends at its dot. */
  last: boolean;
  workspaceId: string;
  active: boolean;
};

/**
 * One step of the Progress column: a dot on a line that runs through every step, the step's name with the panel's
 * actions at its end, then the panel. The dots show each step's state at a glance.
 */
export function ProgressStep({ panel, size, first, last, workspaceId, active }: Props) {
  const { t } = useTranslation();
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const dotTop = (first ? FIRST_TOP_PX : 0) + NAME_ROW_PX / 2;

  return (
    <Box
      data-testid={`right-panel-${panel.id}`}
      sx={{
        ...size,
        position: "relative",
        minHeight: 0,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        pl: `${RAIL_WIDTH_PX}px`,
        pt: first ? `${FIRST_TOP_PX}px` : 0,
        pb: last ? 0.5 : 1.5,
      }}
    >
      {first && last ? null : (
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            left: LINE_X_PX,
            // Dashed, so it never passes for the pane's edge, the line to drag.
            borderLeft: "1px dashed",
            borderColor: "divider",
            top: first ? dotTop : 0,
            bottom: last ? `calc(100% - ${dotTop}px)` : 0,
          }}
        />
      )}
      <Box
        sx={{
          position: "absolute",
          left: LINE_X_PX + 0.5 - DOT_SIZE_PX / 2,
          top: dotTop - DOT_SIZE_PX / 2,
          display: "flex",
        }}
      >
        <StepDot panel={panel} workspaceId={workspaceId} />
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", minHeight: NAME_ROW_PX, pl: 1.75, pr: 1, flexShrink: 0 }}>
        <Typography sx={{ flex: 1, minWidth: 0, fontSize: 12, color: "text.secondary" }}>
          {t(`layout.progressSteps.${panel.id}`)}
        </Typography>
        <Box ref={setActionsSlot} sx={{ display: "flex", alignItems: "center" }} />
      </Box>
      <Box sx={{ flex: "1 1 auto", minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <RightPaneActionsSlot.Provider value={actionsSlot}>
          {panel.render({ workspaceId, active })}
        </RightPaneActionsSlot.Provider>
      </Box>
    </Box>
  );
}
