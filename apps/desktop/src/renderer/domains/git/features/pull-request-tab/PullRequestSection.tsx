import { Box, ButtonBase, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { LuChevronRight } from "react-icons/lu";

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
  /** Given with onToggle, the heading folds the rows away: false shows only the heading. */
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
};

/** One part of the PR pane: a small heading with the count, then its rows. */
export function PullRequestSection({
  title,
  count,
  level,
  divided = true,
  open = true,
  onToggle,
  children,
}: SectionProps) {
  const isPullRequestPart = level === "pull-request";
  const heading = `${title} · ${count}`;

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
        variant={isPullRequestPart ? "caption" : "overline"}
        component="h3"
        sx={{ m: 0, mb: 0.25, display: "block", color: "text.secondary", fontWeight: 600 }}
      >
        {onToggle ? (
          <ButtonBase
            aria-expanded={open}
            onClick={onToggle}
            sx={{
              font: "inherit",
              letterSpacing: "inherit",
              color: "inherit",
              gap: 0.5,
              borderRadius: 0.5,
              "&:hover": { color: "text.primary" },
            }}
          >
            {heading}
            <Box
              component="span"
              sx={{ display: "flex", transform: open ? "rotate(90deg)" : "none", transition: "transform 120ms" }}
            >
              <LuChevronRight size={12} />
            </Box>
          </ButtonBase>
        ) : (
          heading
        )}
      </Typography>
      {open && <Box sx={{ mx: -1 }}>{children}</Box>}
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
  /** A button at the end of the row, shown while the row is hovered or focused. */
  action?: ReactNode;
  /** A smaller, tighter row (caption-sized title) for long lists such as checks and deployments. */
  dense?: boolean;
};

/** One row of a PR pane section: icon, a one-line title, an optional detail line; clicking opens its page. */
export function PullRequestRow({ action, ...row }: RowProps) {
  if (!action) {
    return <RowButton {...row} />;
  }

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "flex-start",
        borderRadius: 1,
        "&:hover": { bgcolor: "action.hover" },
        "& .pull-request-row-action": { opacity: 0 },
        "&:hover .pull-request-row-action, &:focus-within .pull-request-row-action": { opacity: 1 },
      }}
    >
      <RowButton {...row} />
      <Box className="pull-request-row-action" sx={{ flexShrink: 0, alignSelf: "center", pr: 0.5 }}>
        {action}
      </Box>
    </Box>
  );
}

function RowButton({ icon, title, detail, url, onOpen, dense = false }: Omit<RowProps, "action">) {
  return (
    <ButtonBase
      disabled={!url}
      onClick={url ? () => onOpen(url) : undefined}
      title={url ?? undefined}
      sx={{
        width: "100%",
        minWidth: 0,
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        px: 1,
        py: dense ? 0.5 : 0.75,
        borderRadius: 1,
        textAlign: "left",
        "&:hover": { bgcolor: "action.hover" },
        "&.Mui-disabled": { pointerEvents: "none" },
      }}
    >
      <Box sx={{ display: "inline-flex", pt: 0.25, flexShrink: 0 }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant={dense ? "caption" : "body2"} component="div" noWrap>
          {title}
        </Typography>
        {detail}
      </Box>
    </ButtonBase>
  );
}
