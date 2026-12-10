import { Box, useTheme } from "@mui/material";
import type { AgentKind } from "@yishan-io/core";
import { type AgentIconContext, getAgentIconPresentation } from "./agentIconPresentation";

export type AgentIconProps = {
  agentKind: AgentKind;
  context: AgentIconContext;
  label?: string;
  decorative?: boolean;
  /** Draws the single-color glyph in the text color, to sit among line icons. */
  mono?: boolean;
};

/**
 * Renders one centralized agent icon variant with shared component and sizing
 * rules. Uses the brand-color variant when the brand ships one (both light and
 * dark mode) unless `mono` is set, otherwise the mono glyph — white in dark mode, inherited text
 * color in light mode. Returns null gracefully when icon config is missing.
 */
export function AgentIcon({ agentKind, context, label, decorative = false, mono = false }: AgentIconProps) {
  const theme = useTheme();
  const icon = getAgentIconPresentation(agentKind, context);

  if (!icon) {
    return null;
  }

  const isDarkMode = theme.palette.mode === "dark";
  const Icon = mono ? icon.Icon : (icon.ColorIcon ?? icon.Icon);
  return (
    <Box
      sx={{
        width: icon.slotSize,
        height: icon.slotSize,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Icon
        size={icon.slotSize}
        color={isDarkMode && !mono ? theme.palette.common.white : "currentColor"}
        role={decorative ? undefined : "img"}
        aria-hidden={decorative ? true : undefined}
        aria-label={decorative ? undefined : (label ?? "")}
      />
    </Box>
  );
}
