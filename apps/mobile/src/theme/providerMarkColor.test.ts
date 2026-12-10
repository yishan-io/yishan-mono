import { createReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { describe, expect, it } from "vitest";

import { providerMarkColor } from "@/theme/providerMarkColor";

const light = createReactNativeThemeTokens("light");
const dark = createReactNativeThemeTokens("dark");

describe("providerMarkColor", () => {
  it("draws the brand color, and a dark brand white in dark mode", () => {
    expect(providerMarkColor("5786FE", light)).toBe("#5786FE");
    expect(providerMarkColor("5786FE", dark)).toBe("#5786FE");
    expect(providerMarkColor("191919", light)).toBe("#191919");
    expect(providerMarkColor("191919", dark)).toBe("#FFFFFF");
  });

  it("uses the text color for a brand without a color", () => {
    expect(providerMarkColor(undefined, dark)).toBe(dark.colors.textPrimary);
  });
});
