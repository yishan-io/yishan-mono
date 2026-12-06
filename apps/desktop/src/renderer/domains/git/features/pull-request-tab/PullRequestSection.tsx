import { Box, ButtonBase, Typography } from "@mui/material";
import type { ReactNode } from "react";

/** How far a pull request's own parts sit in: past its icon, in line with its title. */
export const PULL_REQUEST_INSET = 3;

type SectionProps = {
  title: string;
  count: number;
  /**
   * "pull-request" for a part of the open pull request (checks, deployments): inset under its title, with a
   * plain heading. "pane" for a part of the pane beside it (history): full width, under a rule, with a small
   * capitals heading.
   */
  level: "pull-request" | "pane";
  /** For a "pane" section: false when nothing is above it to part it from. */
  divided?: boolean;
  children: ReactNode;
};

/** One part of the PR pane: a small heading with the count, then its rows. */
export function PullRequestSection({ title, count, level, divided = true, children }: SectionProps) {
  const isPullRequestPart = level === "pull-request";

  return (
    <Box
      component="section"
      aria-label={title}
      sx={
        isPullRequestPart
          ? { pl: PULL_REQUEST_INSET }
          : divided
            ? { borderTop: 1, borderColor: "divider", pt: 2 }
            : undefined
      }
    >
      <Typography
        variant="caption"
        component="h3"
        sx={{
          m: 0,
          mb: 0.25,
          color: "text.secondary",
          fontWeight: 600,
          ...(isPullRequestPart ? {} : { letterSpacing: "0.08em", textTransform: "uppercase" }),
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
