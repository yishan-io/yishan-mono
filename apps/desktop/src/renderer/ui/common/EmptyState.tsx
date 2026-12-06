import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

type Props = {
  /** A 24px icon for what the area would hold. */
  icon?: ReactNode;
  /** One short sentence: what is missing, or what to do. */
  title: string;
  /** The way forward, such as an Add or Refresh button. */
  action?: ReactNode;
  /** Anything under the action, such as the action's error. */
  children?: ReactNode;
  "data-testid"?: string;
};

/**
 * An empty area: a page, a pane or a tab with nothing to show. Its icon, sentence and action sit in the middle of the
 * space it fills. An empty list inside a page is `EmptyListText` instead.
 */
export function EmptyState({ icon, title, action, children, "data-testid": testId }: Props) {
  return (
    <Box
      data-testid={testId}
      sx={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1.5,
        px: 3,
        py: 6,
        textAlign: "center",
      }}
    >
      {icon ? <Box sx={{ display: "inline-flex", color: "text.disabled" }}>{icon}</Box> : null}
      <Typography variant="body2" color="textSecondary">
        {title}
      </Typography>
      {action}
      {children}
    </Box>
  );
}
