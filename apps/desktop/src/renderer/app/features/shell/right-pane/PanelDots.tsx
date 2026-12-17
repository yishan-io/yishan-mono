import { Box } from "@mui/material";
import type { RightPanel, RightPanelBadge } from "@renderer/app/contracts/rightPanels";

function useNoBadge(): RightPanelBadge {
  return { count: 0 };
}

/** One panel's dot: green when it has something, red when that waits for the user; nothing when empty. */
function PanelDot({ panel, workspaceId }: { panel: RightPanel; workspaceId: string }) {
  const { count, isAlert } = (panel.useBadge ?? useNoBadge)(workspaceId);
  if (count <= 0) return null;
  return (
    <Box
      component="span"
      data-testid={`right-panel-dot-${panel.id}`}
      data-alert={isAlert ? "true" : undefined}
      sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: isAlert ? "error.main" : "primary.main" }}
    />
  );
}

/**
 * The one dot for several panels. Each panel draws its own dot, so its badge hook runs; only the first one
 * shows, and the panels go last to first so the pull request, the one that can wait for the user, comes first.
 */
export function PanelDots({ panels, workspaceId }: { panels: readonly RightPanel[]; workspaceId: string }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        flexShrink: 0,
        "& > :not(:first-of-type)": { display: "none" },
      }}
    >
      {[...panels].reverse().map((panel) => (
        <PanelDot key={panel.id} panel={panel} workspaceId={workspaceId} />
      ))}
    </Box>
  );
}

/**
 * One step's dot on the Progress rail: filled green when the panel has something (red when it waits for the user),
 * a hollow ring when it has nothing yet, and plain grey for a panel without a state.
 */
export function StepDot({ panel, workspaceId }: { panel: RightPanel; workspaceId: string }) {
  const { count, isAlert } = (panel.useBadge ?? useNoBadge)(workspaceId);
  const tone = !panel.useBadge ? "text.disabled" : isAlert ? "error.main" : "primary.main";
  const filled = !panel.useBadge || count > 0;
  return (
    <Box
      component="span"
      data-testid={`progress-step-dot-${panel.id}`}
      data-state={!panel.useBadge ? "plain" : filled ? (isAlert ? "alert" : "on") : "empty"}
      sx={{
        width: 9,
        height: 9,
        borderRadius: "50%",
        boxSizing: "border-box",
        bgcolor: filled ? tone : "background.default",
        border: filled ? 0 : "1.5px solid",
        borderColor: "text.disabled",
      }}
    />
  );
}
