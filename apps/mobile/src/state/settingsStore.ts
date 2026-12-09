import { create } from "zustand";

import { DEFAULT_DEVICE_SETTINGS, type DeviceSettings } from "@/settings/deviceSettings";

type SettingsStoreState = DeviceSettings & {
  setSettings: (settings: DeviceSettings) => void;
};

/** The phone's own preferences as the app uses them now (client state; settingsActions stores them). */
export const useSettingsStore = create<SettingsStoreState>((set) => ({
  ...DEFAULT_DEVICE_SETTINGS,
  setSettings: (settings) => set(settings),
}));
