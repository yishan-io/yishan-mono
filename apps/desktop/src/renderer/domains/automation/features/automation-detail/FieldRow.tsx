import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type FieldRowProps = { label: string; children: ReactNode };

/** Renders one labelled field row in the detail view. */
export function FieldRow({ label, children }: FieldRowProps) {
  return (
    <Box sx={{ display: "flex", gap: 2, py: 1, alignItems: "flex-start" }}>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          minWidth: 120,
          flexShrink: 0,
          pt: 0.1,
        }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}
