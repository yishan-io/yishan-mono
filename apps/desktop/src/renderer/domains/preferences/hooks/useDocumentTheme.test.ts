// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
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

  it("gives the document the variables of the system theme, then of the picked one", async () => {
    const root = document.documentElement;
    renderHook(() => useDocumentTheme());

    expect(root.getAttribute("data-app-theme-mode")).toBe("light");
    expect(root.style.colorScheme).toBe("light");
    expect(root.style.getPropertyValue("--yishan-color-background-app")).toBe("#f7f8fa");
    expect(root.style.getPropertyValue("--yishan-color-action-selected")).toBe("#eceff3");
    expectGitThemeVariables({
      added: "#2ea043",
      modified: "#1a7fd4",
      deleted: "#f85149",
      addedForeground: "#116329",
      addedBackground: "#dafbe1",
      deletedForeground: "#82071e",
      deletedBackground: "#ffebe9",
    });

    seedPreference(themePreference, { theme: "dark" });

    await waitFor(() => expect(root.getAttribute("data-app-theme-mode")).toBe("dark"));
    expect(root.style.colorScheme).toBe("dark");
    expect(root.style.getPropertyValue("--yishan-color-background-app")).toBe("#2b3038");
    expect(root.style.getPropertyValue("--yishan-color-action-selected")).toBe("rgba(221, 226, 233, 0.08)");
    expectGitThemeVariables({
      added: "#3fb950",
      modified: "#58a6ff",
      deleted: "#f85149",
      addedForeground: "#7ee787",
      addedBackground: "rgba(63, 185, 80, 0.15)",
      deletedForeground: "#ffa198",
      deletedBackground: "rgba(248, 81, 73, 0.15)",
    });
  });

  it("gives the document the editor font size", () => {
    seedPreference(editorPreference, { fontSize: 15 });
    renderHook(() => useDocumentTheme());

    expect(document.documentElement.style.getPropertyValue("--yishan-color-editor-font-size-px")).toBe("15px");
  });
});
