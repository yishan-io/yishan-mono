import { Box, CircularProgress, Typography } from "@mui/material";

/** One line saying what is loading or waiting, after a small spinner. A whole pane loading is `CenteredSpinner`. */
export function LoadingLine({ text }: { text: string }) {
  return (
    <Box component="output" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <CircularProgress size={14} aria-hidden />
      <Typography variant="body2" color="textSecondary">
        {text}
      </Typography>
    </Box>
  );
}
