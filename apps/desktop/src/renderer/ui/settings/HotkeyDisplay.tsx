import { Box, Stack, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";

const LARGE_SYMBOL_KEYS = new Set(["⌘", "⇧", "⌃", "⌥", "↵"]);

/**
 * Renders a horizontal sequence of keyboard keys with visual `<kbd>` styling.
 *
 * @example
 * ```tsx
 * <HotkeyDisplay keys={["Cmd", "Shift", "P"]} />
 * ```
 */
export function HotkeyDisplay({ keys }: { keys: readonly string[] }) {
  return (
    <Stack
      direction="row"
      spacing={0.5}
      useFlexGap
      sx={{
        flexWrap: "wrap",
        alignItems: "center",
      }}
    >
      {keys.map((key, index) => (
        <Stack
          key={key}
          direction="row"
          spacing={0.5}
          sx={{
            alignItems: "center",
          }}
        >
          {index > 0 ? (
            <Typography
              variant="body2"
              aria-hidden="true"
              sx={{
                color: "text.secondary",
                fontSize: 14,
              }}
            >
              +
            </Typography>
          ) : null}
          <Box
            component="kbd"
            sx={{
              px: 0.75,
              py: 0.3,
              height: 22,
              borderRadius: 0.5,
              border: 1,
              borderColor: "divider",
              bgcolor: "background.paper",
              typography: "caption",
              fontFamily: MONO_FONT_FAMILY,
              lineHeight: 1.2,
              display: "inline-flex",
              alignItems: "center",
            }}
          >
            <Box component="span" sx={LARGE_SYMBOL_KEYS.has(key) ? { fontSize: 14, fontWeight: 600 } : undefined}>
              {key}
            </Box>
          </Box>
        </Stack>
      ))}
    </Stack>
  );
}
