import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";

/** Brands darker than this read as black: in dark mode they are drawn white, as on the desktop. */
const DARK_BRAND_LUMINANCE = 0.25;

/**
 * The color a provider's mono mark is drawn in, as the desktop's `getPiProviderIconColor`: the brand color, white for
 * a dark brand in dark mode, and the text color for a brand without one.
 */
export function providerMarkColor(brandColor: string | undefined, tokens: ReactNativeThemeTokens): string {
  if (!brandColor || !/^[0-9a-f]{6}$/i.test(brandColor)) return tokens.colors.textPrimary;
  const value = Number.parseInt(brandColor, 16);
  const luminance = (0.299 * (value >> 16) + 0.587 * ((value >> 8) & 0xff) + 0.114 * (value & 0xff)) / 255;
  if (tokens.mode === "dark" && luminance < DARK_BRAND_LUMINANCE) return "#FFFFFF";
  return `#${brandColor}`;
}
