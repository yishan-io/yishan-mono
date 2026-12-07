import { Box } from "@mui/material";
import { type Theme, lighten } from "@mui/material/styles";
import type { ReactNode } from "react";
import { renderProjectIcon } from "./projectIcons";

type Props = {
  icon?: string | null;
  /** Colors the icon's line and, faintly, its inside; empty keeps the text color. */
  color?: string | null;
  /** The icon's size in pixels. */
  size?: number;
  testId?: string;
  /** A glyph drawn in place of the preset icon, in the same style. */
  children?: ReactNode;
};

/** A project's or a local folder's icon drawn in its color, without a background. */
export function ProjectIcon({ icon, color, size = 16, testId, children }: Props) {
  return (
    <Box
      component="span"
      data-testid={testId}
      sx={{
        display: "inline-flex",
        flexShrink: 0,
        color: (theme: Theme) => iconColor(theme, color),
        "& svg": { fill: "currentColor", fillOpacity: 0.15, strokeWidth: 1.5 },
      }}
    >
      {children ?? renderProjectIcon(icon ?? undefined, size)}
    </Box>
  );
}

/** The presets are dark enough to sit on a light background; a dark one gets a lighter hex color. Theme paths pass through. */
function iconColor(theme: Theme, color?: string | null): string {
  if (!color) return "inherit";
  if (theme.palette.mode === "dark" && color.startsWith("#")) return lighten(color, 0.4);
  return color;
}
