import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type FieldRowProps = { label: string; children: ReactNode };

/** Renders one labelled field row in the detail view. */
export function FieldRow({ label, children }: FieldRowProps) {
  return (
    <Box sx={{ display: "flex", gap: 2, py: 0.75, alignItems: "flex-start" }}>
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          width: 120,
          flexShrink: 0,
          // Lines the small label up with the body-sized value beside it.
          lineHeight: "20px",
        }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}
