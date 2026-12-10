import { createReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { describe, expect, it } from "vitest";

import { projectIconColor } from "@/theme/projectIconColor";

const light = createReactNativeThemeTokens("light");
const dark = createReactNativeThemeTokens("dark");

describe("projectIconColor", () => {
  it("keeps a preset color in light mode", () => {
    expect(projectIconColor("#2563eb", light)).toBe("#2563eb");
  });

  it("lightens a hex color by 40% in dark mode, as the desktop does", () => {
    expect(projectIconColor("#000000", dark)).toBe("#666666");
    expect(projectIconColor("#2563eb", dark)).toBe("#7ca1f3");
  });

  it("passes a color that is not a six-digit hex through", () => {
    expect(projectIconColor("tomato", dark)).toBe("tomato");
  });

  it("uses the secondary text color when there is no color", () => {
    expect(projectIconColor(undefined, dark)).toBe(dark.colors.textSecondary);
    expect(projectIconColor("", light)).toBe(light.colors.textSecondary);
  });
});
