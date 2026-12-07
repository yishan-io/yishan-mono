import { Box, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { ReactNode } from "react";

type Props = {
  title: string;
  isLoading: boolean;
  loadingLabel: string;
  isEmpty: boolean;
  emptyLabel: string;
  /** The chart; its plot is 240 pixels high. */
  children: ReactNode;
};

/** A titled chart. */
export function ChartCard({ title, isLoading, loadingLabel, isEmpty, emptyLabel, children }: Props) {
  if (isLoading) return <ChartMessage height={272}>{loadingLabel}</ChartMessage>;

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
        {title}
      </Typography>
      {/* No fixed height: the chart's legend sits above its plot, outside the chart's own height. */}
      <Box sx={{ width: "100%" }}>{isEmpty ? <ChartMessage height={240}>{emptyLabel}</ChartMessage> : children}</Box>
    </Box>
  );
}

function ChartMessage({ height, children }: { height: number | string; children: ReactNode }) {
  return (
    <Box sx={{ height, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Typography variant="body2" color="textSecondary">
        {children}
      </Typography>
    </Box>
  );
}

type StatProps = {
  label: string;
  value: ReactNode;
  color?: string;
};

/** A labelled number. */
export function Stat({ label, value, color }: StatProps) {
  return (
    <Box>
      <Typography variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, fontFamily: MONO_FONT_FAMILY, color }}>
        {value}
      </Typography>
    </Box>
  );
}
