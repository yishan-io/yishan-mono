import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type SettingsSectionHeaderProps = {
  title: ReactNode;
  description?: string;
  action?: ReactNode;
};

/**
 * Renders one section heading used above a settings card.
 */
export function SettingsSectionHeader({ title, description, action }: SettingsSectionHeaderProps) {
  return (
    <Box sx={{ px: 0.5, mb: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
          {title}
        </Typography>
        {action ? <Box className="electron-webkit-app-region-no-drag">{action}</Box> : null}
      </Box>
      {description ? (
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
          }}
        >
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}
