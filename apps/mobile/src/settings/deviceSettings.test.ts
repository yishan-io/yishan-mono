import { describe, expect, it } from "vitest";

import { DEFAULT_DEVICE_SETTINGS, parseDeviceSettings, resolveColorScheme } from "@/settings/deviceSettings";

describe("parseDeviceSettings", () => {
  it("reads a stored theme mode", () => {
    expect(parseDeviceSettings('{"themeMode":"dark"}')).toEqual({ themeMode: "dark" });
  });

  it("falls back to the defaults for nothing, broken JSON or unknown values", () => {
    expect(parseDeviceSettings(null)).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings("{oops")).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings('"dark"')).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(parseDeviceSettings('{"themeMode":"sepia"}')).toEqual({ themeMode: "system" });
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
