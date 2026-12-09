import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";

/** How far a preset color moves toward white in dark mode, as the desktop's `lighten(color, 0.4)`. */
const DARK_MODE_LIGHTEN = 0.4;
const HEX_COLOR = /^#([0-9a-f]{6})$/i;

/**
 * The color a project or folder icon is drawn in. The presets are dark enough for a light background; in dark mode a
 * hex color is lightened the way the desktop does it. No color means the secondary text color.
 */
export function projectIconColor(color: string | undefined, tokens: ReactNativeThemeTokens): string {
  if (!color) return tokens.colors.textSecondary;
  const match = HEX_COLOR.exec(color);
  if (tokens.mode !== "dark" || !match?.[1]) return color;
  const value = Number.parseInt(match[1], 16);
  const channels = [value >> 16, (value >> 8) & 0xff, value & 0xff];
  const lighter = channels.map((channel) => Math.round(channel + (255 - channel) * DARK_MODE_LIGHTEN));
  return `#${lighter.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
