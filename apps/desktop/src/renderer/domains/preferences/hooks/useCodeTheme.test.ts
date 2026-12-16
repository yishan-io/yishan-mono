// @vitest-environment jsdom

import { useMediaQuery } from "@mui/material";
import { CODE_THEME_FAMILIES, type CodeThemeFamilyId, resolveCodeTheme } from "@renderer/ui/codeThemes";
import { renderHook, waitFor } from "@testing-library/react";
import { SEMANTIC_COLOR_TOKENS } from "@yishan-io/design-tokens";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedPreference } from "../preference.testUtils";
import { editorPreference } from "../queries/editorPreference";
import { useCodeTheme } from "./useCodeTheme";

// Mock useMediaQuery to control system preference
vi.mock("@mui/material", async () => {
  const actual = await vi.importActual("@mui/material");
  return { ...actual, useMediaQuery: vi.fn(() => false) };
});

const mockUseMediaQuery = vi.mocked(useMediaQuery);

afterEach(() => {
  vi.clearAllMocks();
  // Reset useMediaQuery to default (no system dark preference = "light")
  mockUseMediaQuery.mockReturnValue(false);
});

describe("useCodeTheme", () => {
  beforeEach(() => {
    seedPreference(editorPreference, { codeTheme: "yishan" });
    mockUseMediaQuery.mockReturnValue(false);
  });

  it("resolves the yishan-light palette with the default system preference when the system prefers light", () => {
    // Default themePreference is "system" (useMediaQuery returns false = light)
    const { result } = renderHook(() => useCodeTheme());

    expect(result.current.mode).toBe("light");
    expect(result.current.themeName).toBe("yishan-light");
    expect(result.current.palette.background).toBe(SEMANTIC_COLOR_TOKENS.light.background.editor);
  });

  it("resolves the yishan-dark palette when system prefers dark", () => {
    mockUseMediaQuery.mockReturnValue(true); // system dark

    const { result } = renderHook(() => useCodeTheme());

    expect(result.current.mode).toBe("dark");
    expect(result.current.themeName).toBe("yishan-dark");
    expect(result.current.palette.background).toBe(SEMANTIC_COLOR_TOKENS.dark.background.editor);
  });

  it.each(CODE_THEME_FAMILIES.map((f) => [f.id, "light"] as const))(
    "resolves %s-light themeName and palette correctly",
    (familyId) => {
      mockUseMediaQuery.mockReturnValue(false); // ensure light
      seedPreference(editorPreference, { codeTheme: familyId });
      const { result } = renderHook(() => useCodeTheme());

      expect(result.current.themeName).toBe(`${familyId}-light`);
      expect(result.current.palette).toEqual(resolveCodeTheme(familyId, "light"));
    },
  );

  it.each(CODE_THEME_FAMILIES.map((f) => [f.id, "dark"] as const))(
    "resolves %s-dark themeName and palette correctly",
    (familyId) => {
      mockUseMediaQuery.mockReturnValue(true); // ensure dark
      seedPreference(editorPreference, { codeTheme: familyId });
      const { result } = renderHook(() => useCodeTheme());

      expect(result.current.themeName).toBe(`${familyId}-dark`);
      expect(result.current.palette).toEqual(resolveCodeTheme(familyId, "dark"));
    },
  );

  it("reacts to code theme changes", async () => {
    mockUseMediaQuery.mockReturnValue(false); // light
    const { result } = renderHook(() => useCodeTheme());

    expect(result.current.themeName).toBe("yishan-light");

    seedPreference(editorPreference, { codeTheme: "dracula" });

    await waitFor(() => expect(result.current.themeName).toBe("dracula-light"));
  });

  it("reacts to themeMode changes", () => {
    mockUseMediaQuery.mockReturnValue(false); // light
    const { result, rerender } = renderHook(() => useCodeTheme());
    expect(result.current.mode).toBe("light");

    mockUseMediaQuery.mockReturnValue(true);
    rerender();

    expect(result.current.mode).toBe("dark");
    expect(result.current.themeName).toBe("yishan-dark");
  });
});
