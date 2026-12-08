import { Box, LinearProgress, Typography } from "@mui/material";
import type { SubscriptionUsageWindow } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import {
  currentPercent,
  formatPercent,
  formatReset,
  usageLevel,
  usageLevelColor,
  windowLabel,
} from "./usagePresentation";

type Props = {
  window: SubscriptionUsageWindow;
  now: number;
};

const BAR_SX = { height: 4, borderRadius: 2 } as const;

/** One limit window: its name, when it starts over, how much of it is used, and a bar. */
export function UsageWindowRow({ window, now }: Props) {
  const { t, i18n } = useTranslation();
  const percent = currentPercent(window, now);
  const level = usageLevel(percent);
  const barColor = level === "normal" ? "primary" : level;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
        <Typography variant="body2" noWrap>
          {windowLabel(window, t)}
        </Typography>
        <Typography variant="caption" color="textSecondary" noWrap sx={{ flex: 1, textAlign: "right" }}>
          {formatReset(window, now, t, i18n.language)}
        </Typography>
        <Typography variant="body2" sx={{ minWidth: 36, textAlign: "right", color: usageLevelColor(level) }}>
          {formatPercent(percent)}
        </Typography>
      </Box>
      <LinearProgress variant="determinate" color={barColor} value={Math.min(100, percent)} sx={BAR_SX} />
    </Box>
  );
}
