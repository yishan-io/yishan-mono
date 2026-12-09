import { describe, expect, it } from "vitest";

import {
  DEFAULT_DEVICE_SETTINGS,
  parseDeviceSettings,
  resolveColorScheme,
  resolveLanguage,
} from "@/settings/deviceSettings";

describe("parseDeviceSettings", () => {
  it("reads a stored theme mode", () => {
    expect(parseDeviceSettings('{"themeMode":"dark","language":"zh"}')).toEqual({ themeMode: "dark", language: "zh" });
  });

  it("falls back to the defaults for nothing, broken JSON or unknown values", () => {
    expect(parseDeviceSettings(null)).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings("{oops")).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings('"dark"')).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings('{"themeMode":"sepia","language":"fr"}')).toEqual({
      themeMode: "system",
      language: "system",
    });
  });
});

describe("resolveColorScheme", () => {
  it("follows the phone in system mode", () => {
    expect(resolveColorScheme("system", "dark")).toBe("dark");
    expect(resolveColorScheme("system", null)).toBe("light");
  });

  it("keeps a chosen mode whatever the phone uses", () => {
    expect(resolveColorScheme("light", "dark")).toBe("light");
    expect(resolveColorScheme("dark", "light")).toBe("dark");
  });
});

describe("resolveLanguage", () => {
  it("follows the phone in system mode: Chinese for any zh variant, else English", () => {
    expect(resolveLanguage("system", "zh")).toBe("zh");
    expect(resolveLanguage("system", "ZH")).toBe("zh");
    expect(resolveLanguage("system", "fr")).toBe("en");
    expect(resolveLanguage("system", null)).toBe("en");
  });

  it("keeps a chosen language whatever the phone uses", () => {
    expect(resolveLanguage("en", "zh")).toBe("en");
    expect(resolveLanguage("zh", "en")).toBe("zh");
  });
});
