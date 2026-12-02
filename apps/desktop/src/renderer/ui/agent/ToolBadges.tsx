import { Box, Typography } from "@mui/material";

/** Compact diff-stat badge used by edit and write tools. */
export function ToolDiffStats({ stats, highlight }: { stats: { added: number; removed: number }; highlight: boolean }) {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, flexShrink: 0 }}>
      <Typography
        variant="mono"
        component="span"
        sx={{
          color: highlight ? "success.main" : "text.primary",
        }}
      >
        +{stats.added}
      </Typography>
      <Typography
        variant="mono"
        component="span"
        sx={{
          color: highlight ? "error.main" : "text.primary",
        }}
      >
        -{stats.removed}
      </Typography>
    </Box>
  );
}

/** Compact line-range badge used by read tools. */
export function ToolLineRange({ lineRange }: { lineRange: string }) {
  return (
    <Typography
      variant="mono"
      component="span"
      data-testid="read-tool-line-range"
      sx={{
        color: "info.main",
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {lineRange}
    </Typography>
  );
}

/** Compact summary badge used by memory and agent tool summaries. */
export function ToolSummaryBadge({ label, color }: { label: string; color: string }) {
  return (
    <Typography
      variant="mono"
      component="span"
      sx={{
        color,
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {label}
    </Typography>
  );
}
