import { describe, expect, it } from "vitest";
import { FALLBACK_PROVIDER_ICON, getPiProviderIcon, getPiProviderIconColor } from "./piProviderVisuals";

describe("pi provider visuals", () => {
  it("switches dark brands to white in dark mode and keeps colored brands", () => {
    expect(getPiProviderIconColor("deepseek", true)).toBe(getPiProviderIconColor("deepseek", false));
    expect(getPiProviderIconColor("github-copilot", false)).toBe("#000000");
    expect(getPiProviderIconColor("github-copilot", true)).toBe("#FFFFFF");
  });

  it("falls back to the neutral cloud icon and inherited color for unknown providers", () => {
    expect(getPiProviderIcon("not-a-provider")).toBe(FALLBACK_PROVIDER_ICON);
    expect(getPiProviderIconColor("not-a-provider", false)).toBeUndefined();
  });
});
