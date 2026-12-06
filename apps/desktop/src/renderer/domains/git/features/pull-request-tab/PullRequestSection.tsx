import { Box, ButtonBase, Typography } from "@mui/material";
import type { ReactNode } from "react";

type SectionProps = {
  title: string;
  count: number;
  /** Draws a rule above the section, to part it from the one before. */
  divided?: boolean;
  children: ReactNode;
};

/** One part of the PR pane (checks, deployments, history): a small heading with the count, then its rows. */
export function PullRequestSection({ title, count, divided = true, children }: SectionProps) {
  return (
    <Box
      component="section"
      aria-label={title}
      sx={divided ? { borderTop: 1, borderColor: "divider", pt: 2 } : undefined}
    >
      <Typography
        variant="caption"
        component="h3"
        sx={{
          m: 0,
          mb: 0.5,
          color: "text.secondary",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        {title} · {count}
      </Typography>
      <Box sx={{ mx: -1 }}>{children}</Box>
    </Box>
  );
}

type RowProps = {
  /** The state mark at the start of the row. */
  icon: ReactNode;
  title: string;
  /** A second, smaller line. */
  detail?: ReactNode;
  /** Opened when the row is clicked; a row without one is not clickable. */
  url?: string | null;
  onOpen: (url: string) => void;
};

/** One row of a PR pane section: icon, a one-line title, an optional detail line; clicking opens its page. */
export function PullRequestRow({ icon, title, detail, url, onOpen }: RowProps) {
  return (
    <ButtonBase
      disabled={!url}
      onClick={url ? () => onOpen(url) : undefined}
      title={url ?? undefined}
      sx={{
        width: "100%",
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        px: 1,
        py: 0.75,
        borderRadius: 1,
        textAlign: "left",
        "&:hover": { bgcolor: "action.hover" },
        "&.Mui-disabled": { pointerEvents: "none" },
      }}
    >
      <Box sx={{ display: "inline-flex", pt: 0.25, flexShrink: 0 }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" noWrap>
          {title}
        </Typography>
        {detail}
      </Box>
    </ButtonBase>
  );
}
