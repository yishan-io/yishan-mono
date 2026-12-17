import { alpha, Box, useTheme } from "@mui/material";

/** Distant hills along the foot of an empty workspace: faint enough to read as paper, hidden in a short window. */
export function LaunchHills() {
  const theme = useTheme();
  const ink = theme.palette.text.primary;
  const isDark = theme.palette.mode === "dark";

  return (
    <Box
      component="svg"
      aria-hidden
      viewBox="0 0 1196 260"
      preserveAspectRatio="none"
      sx={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        width: "100%",
        height: 220,
        pointerEvents: "none",
        "@media (max-height: 720px)": { display: "none" },
      }}
    >
      <path
        d="M0 210 C120 190 180 120 260 128 C330 135 360 170 430 160 C520 146 560 70 650 76 C740 82 780 150 860 150 C930 150 980 110 1050 118 C1110 125 1150 160 1196 170 L1196 260 L0 260 Z"
        fill={alpha(ink, isDark ? 0.03 : 0.025)}
      />
      <path
        d="M0 236 C140 224 220 186 320 192 C420 198 470 222 560 214 C660 205 720 168 820 174 C920 180 980 212 1080 206 C1130 203 1170 196 1196 200 L1196 260 L0 260 Z"
        fill={alpha(ink, isDark ? 0.05 : 0.045)}
      />
    </Box>
  );
}
