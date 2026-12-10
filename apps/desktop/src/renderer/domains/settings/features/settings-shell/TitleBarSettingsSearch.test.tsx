// @vitest-environment jsdom

import { i18n, initI18n } from "@renderer/i18n";
import { renderHook } from "@testing-library/react";
import { afterAll, describe, expect, it } from "vitest";
import { useSettingsSearch } from "./useSettingsSearch";

describe("Title bar settings search", () => {
  afterAll(async () => {
    await i18n.changeLanguage("en");
  });

  it.each([
    ["en", "ports"],
    ["en", "subscription usage"],
    ["zh", "端口"],
    ["zh", "订阅用量"],
  ])("finds the widget switches in %s by %s", async (language, query) => {
    await initI18n();
    await i18n.changeLanguage(language);
    const { result } = renderHook(() => useSettingsSearch(query));
    expect(result.current?.map((entry) => entry.id)).toContain("appearance-title-bar");
  });
});
