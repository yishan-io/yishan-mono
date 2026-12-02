import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  label: string;
  children: ReactNode;
};

const SIDEBAR_SECTION_TITLE_SX = { display: "block", mb: 0.5 };

/** One captioned field in the Local Task metadata sidebar. */
export function MetadataField({ label, children }: Props) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={SIDEBAR_SECTION_TITLE_SX}>
        {label}
      </Typography>
      {children}
    </Box>
  );
}
