// @vitest-environment jsdom

import { i18n, initI18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { seedPreference } from "../preference.testUtils";
import { languagePreference } from "../queries/languagePreference";
import { useAppLanguage } from "./useAppLanguage";

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
  vi.restoreAllMocks();
});

it("shows the system language, then the picked one", async () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("zh-CN");
  await initI18n();
  expect(i18n.language).toBe("zh");
  renderHook(() => useAppLanguage());
  expect(i18n.language).toBe("zh");

  seedPreference(languagePreference, { language: "en" });
  await waitFor(() => expect(i18n.language).toBe("en"));
});
