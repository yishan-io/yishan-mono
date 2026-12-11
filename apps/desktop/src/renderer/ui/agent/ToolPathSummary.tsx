import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

/**
 * The summary row of a tool card: the icon, the action the call took (such as
 * "Write plan"), and what it acted on.
 */
export function ToolPathSummary({
  icon,
  action,
  path,
  suffix = null,
  inlineSuffix = false,
  wrap = true,
}: {
  icon: ReactNode;
  /** The action, so that a card says which tool ran; muted, before the path. */
  action?: string;
  path: string;
  suffix?: ReactNode;
  inlineSuffix?: boolean;
  /** When false the summary stays on one line with an ellipsis (e.g. collapsed bash commands). */
  wrap?: boolean;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.75, minWidth: 0, flex: 1 }}>
      <Box
        component="span"
        aria-hidden
        sx={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          opacity: 0.8,
          mt: "1px",
        }}
      >
        {icon}
      </Box>
      {action ? (
        <Typography
          component="span"
          variant="mono"
          // the mono variant's size and line height, in the body font, so both sit on one baseline
          sx={{ fontFamily: "inherit", flexShrink: 0, color: "text.secondary", fontWeight: 500, whiteSpace: "nowrap" }}
        >
          {action}
        </Typography>
      ) : null}
      <Typography
        variant="mono"
        component="pre"
        sx={{
          whiteSpace: wrap ? "pre-wrap" : "nowrap",
          // a long script scrolls instead of filling the chat, as a tool's output does
          maxHeight: wrap ? 200 : undefined,
          overflow: wrap ? "auto" : "hidden",
          textOverflow: wrap ? undefined : "ellipsis",
          m: 0,
          minWidth: 0,
          flex: 1,
          color: "text.primary",
        }}
      >
        {path}
        {inlineSuffix ? suffix : null}
      </Typography>
      {inlineSuffix ? null : suffix}
    </Box>
  );
}
