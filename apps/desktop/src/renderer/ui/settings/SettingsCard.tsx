import { Paper } from "@mui/material";
import type { ReactNode } from "react";

type SettingsCardProps = {
  children: ReactNode;
};

/**
 * Renders one standardized settings card container.
 */
export function SettingsCard({ children }: SettingsCardProps) {
  return (
    <Paper
      variant="outlined"
      sx={{
        px: 2.5,
        py: 1,
        borderRadius: 2,
      }}
    >
      {children}
    </Paper>
  );
}
