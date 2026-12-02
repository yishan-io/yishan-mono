import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  icon: ReactNode;
  label: string;
  value: ReactNode;
};

/**
 * Renders one bordered icon, caption and monospace value tile of the workspace insights summary row.
 */
export function StatCard({ icon, label, value }: Props) {
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 120,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        p: 1.5,
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      {icon}
      <Box>
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
          }}
        >
          {label}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, fontFamily: "monospace" }}>
          {value}
        </Typography>
      </Box>
    </Box>
  );
}
