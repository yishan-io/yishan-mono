import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { Stat } from "./ChartCard";

type Props = {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  /** The value's color, when it matches a chart series. */
  color?: string;
};

/**
 * One bordered tile of a summary row: an optional icon, a caption and a monospace value.
 */
export function StatCard({ icon, label, value, color }: Props) {
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 120,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        bgcolor: "background.paper",
        p: 1.5,
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      {icon}
      <Stat label={label} value={value} color={color} />
    </Box>
  );
}
