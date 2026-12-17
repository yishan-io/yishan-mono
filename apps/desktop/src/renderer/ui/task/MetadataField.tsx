import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  label: string;
  children: ReactNode;
};

/** One row of the Local Task metadata sidebar: a grey label on the left, its value beside it. */
export function MetadataField({ label, children }: Props) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", columnGap: 1.5, alignItems: "start" }}>
      {/* Lines the label up with a one-line value's text, which sits in a ~28px control. */}
      <Typography variant="caption" color="textSecondary" sx={{ lineHeight: "28px" }} noWrap>
        {label}
      </Typography>
      <Box sx={{ minWidth: 0, minHeight: 28, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        {children}
      </Box>
    </Box>
  );
}
