import { Box, Typography } from "@mui/material";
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
      <Typography
        variant="overline"
        component="h3"
        sx={{ m: 0, mb: 1, display: "block", color: "text.secondary", fontWeight: 600 }}
      >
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
