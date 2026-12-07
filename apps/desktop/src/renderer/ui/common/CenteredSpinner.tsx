import { Box, CircularProgress } from "@mui/material";

export type CenteredSpinnerProps = {
  /** CircularProgress size in pixels. Defaults to 20. */
  size?: number;
  /** Vertical padding. Defaults to 4. */
  py?: number;
  /** What is loading, for screen readers. */
  label?: string;
};

/**
 * The one loading placeholder for a page, pane, panel or table: a spinner in the middle of the space it fills (it
 * grows to fill a flex column), with padding above and below.
 *
 * @example
 * ```tsx
 * {isLoading ? <CenteredSpinner /> : <DataTable ... />}
 * ```
 */
export function CenteredSpinner({ size = 20, py = 4, label }: CenteredSpinnerProps) {
  return (
    <Box sx={{ flex: 1, py, display: "flex", justifyContent: "center", alignItems: "center" }}>
      <CircularProgress size={size} aria-label={label} />
    </Box>
  );
}
