import { Box } from "@mui/material";
import type { IconType } from "react-icons";
import { LuCircleCheck, LuCircleMinus, LuCircleX, LuClock, LuRefreshCw } from "react-icons/lu";

type RunStatusIconProps = {
  /** The run status to present, or null when the automation has not run yet. */
  status: string | null;
  /** The icon size in pixels, selected by the calling view. */
  size: number;
};

type RunStatusIconConfig = {
  color: string;
  Icon: IconType;
};

const PENDING_CONFIG: RunStatusIconConfig = { color: "text.disabled", Icon: LuClock };

const ICON_CONFIG_BY_RUN_STATUS: Record<string, RunStatusIconConfig> = {
  succeeded: { color: "success.main", Icon: LuCircleCheck },
  failed: { color: "error.main", Icon: LuCircleX },
  running: { color: "warning.main", Icon: LuRefreshCw },
  pending: PENDING_CONFIG,
  skipped: { color: "text.disabled", Icon: LuCircleMinus },
};

/** Renders a colored icon for an automation run without labels or tooltip behavior. */
export function RunStatusIcon({ status, size }: RunStatusIconProps) {
  if (status === null) {
    return null;
  }

  // A status this build does not know yet shows as pending rather than nothing.
  const { color, Icon } = ICON_CONFIG_BY_RUN_STATUS[status] ?? PENDING_CONFIG;

  return (
    <Box
      component="span"
      data-testid="automation-run-status-icon"
      sx={{ display: "inline-flex", color, flexShrink: 0 }}
    >
      <Icon size={size} />
    </Box>
  );
}
