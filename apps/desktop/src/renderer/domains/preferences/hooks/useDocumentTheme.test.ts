// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { SEMANTIC_COLOR_TOKENS } from "@yishan-io/design-tokens";
import { afterEach, describe, expect, it, vi } from "vitest";
import { seedPreference } from "../preference.testUtils";
import { editorPreference } from "../queries/editorPreference";
import { themePreference } from "../queries/themePreference";
import { useDocumentTheme } from "./useDocumentTheme";

vi.mock("@mui/material", async () => {
  const actual = await vi.importActual<typeof import("@mui/material")>("@mui/material");
  return {
    ...actual,
    useMediaQuery: vi.fn(() => false),
  };
});

type GitThemeVariableValues = {
  added: string;
  modified: string;
  deleted: string;
  addedForeground: string;
  addedBackground: string;
  deletedForeground: string;
  deletedBackground: string;
};

function expectGitThemeVariables(values: GitThemeVariableValues) {
  const rootStyle = document.documentElement.style;
  expect(rootStyle.getPropertyValue("--yishan-color-git-diff-added")).toBe(values.added);
  expect(rootStyle.getPropertyValue("--yishan-color-git-diff-modified")).toBe(values.modified);
  expect(rootStyle.getPropertyValue("--yishan-color-git-diff-deleted")).toBe(values.deleted);
  expect(rootStyle.getPropertyValue("--yishan-color-git-inline-added-foreground")).toBe(values.addedForeground);
  expect(rootStyle.getPropertyValue("--yishan-color-git-inline-added-background")).toBe(values.addedBackground);
  expect(rootStyle.getPropertyValue("--yishan-color-git-inline-deleted-foreground")).toBe(values.deletedForeground);
  expect(rootStyle.getPropertyValue("--yishan-color-git-inline-deleted-background")).toBe(values.deletedBackground);
  expect(rootStyle.getPropertyValue("--yishan-color-git-pierre-fallback-added")).toBe("#0dbe4e");
  expect(rootStyle.getPropertyValue("--yishan-color-git-pierre-fallback-deleted")).toBe("#ff2e3f");
}

describe("useDocumentTheme", () => {
  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    document.documentElement.removeAttribute("data-app-theme-mode");
    document.documentElement.removeAttribute("style");
  });

  function expectModeVariables(mode: "light" | "dark") {
    const tokens = SEMANTIC_COLOR_TOKENS[mode];
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--yishan-color-background-app")).toBe(tokens.background.app);
    expect(root.style.getPropertyValue("--yishan-color-action-selected")).toBe(tokens.action.selected);
    expectGitThemeVariables({
      added: tokens.gitDiff.added,
      modified: tokens.gitDiff.modified,
      deleted: tokens.gitDiff.deleted,
      addedForeground: tokens.gitDiff.inline.added.foreground,
      addedBackground: tokens.gitDiff.inline.added.background,
      deletedForeground: tokens.gitDiff.inline.deleted.foreground,
      deletedBackground: tokens.gitDiff.inline.deleted.background,
    });
  }

  it("gives the document the variables of the system theme, then of the picked one", async () => {
    const root = document.documentElement;
    renderHook(() => useDocumentTheme());

    expect(root.getAttribute("data-app-theme-mode")).toBe("light");
    expect(root.style.colorScheme).toBe("light");
    expectModeVariables("light");

    seedPreference(themePreference, { theme: "dark" });

    await waitFor(() => expect(root.getAttribute("data-app-theme-mode")).toBe("dark"));
    expect(root.style.colorScheme).toBe("dark");
    expectModeVariables("dark");
  });

  it("gives the document the editor font size", () => {
    seedPreference(editorPreference, { fontSize: 15 });
    renderHook(() => useDocumentTheme());

    expect(document.documentElement.style.getPropertyValue("--yishan-color-editor-font-size-px")).toBe("15px");
  });
});
