import { Box, Tooltip } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { LuCircle, LuCircleCheck, LuCircleX, LuLink2Off } from "react-icons/lu";
import { RiProgress4Line } from "react-icons/ri";

const STATUS_ICONS: Record<string, typeof LuCircle> = {
  new: LuCircle,
  progressing: RiProgress4Line,
  done: LuCircleCheck,
  cancelled: LuCircleX,
  unlinked: LuLink2Off,
};

const STATUS_COLORS: Record<string, string> = {
  new: "text.secondary",
  progressing: "warning.light",
  done: "success.main",
  cancelled: "error.main",
  unlinked: "text.disabled",
};

/** Status meanings shown by a Local Task or its workspace relationship. */
export type LocalTaskStatusIconStatus = Task["status"] | "unlinked";

type LocalTaskStatusIconProps = {
  status: LocalTaskStatusIconStatus;
  label?: string;
  size?: number;
};

/** Renders an accessible, tooltip-labelled icon for a Local Task status. */
export function LocalTaskStatusIcon({ status, label, size = 15 }: LocalTaskStatusIconProps) {
  // The daemon validates task statuses; the UI additionally supports "unlinked".
  // biome-ignore lint/style/noNonNullAssertion: the daemon-owned status is a known icon key.
  const StatusIcon = STATUS_ICONS[status]!;

  const icon = (
    <Box
      component="span"
      role={label ? "img" : undefined}
      aria-label={label}
      sx={{ display: "inline-flex", flexShrink: 0, color: STATUS_COLORS[status] }}
    >
      <StatusIcon aria-hidden={Boolean(label)} data-testid="local-task-status-icon" size={size} />
    </Box>
  );

  return label ? <Tooltip title={label}>{icon}</Tooltip> : icon;
}
