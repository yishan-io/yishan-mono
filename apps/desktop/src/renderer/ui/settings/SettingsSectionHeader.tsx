import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type SettingsSectionHeaderProps = {
  title: ReactNode;
  description?: string;
  action?: ReactNode;
  /** "subsection" for a heading inside a section: smaller, so the two levels read apart. */
  level?: "section" | "subsection";
};

/**
 * Renders one section heading used above a settings card.
 */
export function SettingsSectionHeader({ title, description, action, level = "section" }: SettingsSectionHeaderProps) {
  return (
    <Box sx={{ px: 0.5, mb: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
        <Typography
          variant={level === "section" ? "subtitle1" : "body2"}
          sx={{ fontWeight: level === "section" ? 700 : 600, lineHeight: 1.3 }}
        >
          {title}
        </Typography>
        {action ? <Box className="electron-webkit-app-region-no-drag">{action}</Box> : null}
      </Box>
      {description ? (
        <Typography variant="caption" color="textSecondary">
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}
