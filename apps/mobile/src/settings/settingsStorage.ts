import * as SecureStore from "expo-secure-store";

import { type DeviceSettings, parseDeviceSettings } from "@/settings/deviceSettings";

const SETTINGS_KEY = "yishan.settings";

/** The phone's own preferences, kept in expo-secure-store, the app's only local storage; none of it is a secret. */
export const settingsStorage = {
  async load(): Promise<DeviceSettings> {
    return parseDeviceSettings(await SecureStore.getItemAsync(SETTINGS_KEY));
  },

  save(settings: DeviceSettings): Promise<void> {
    return SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(settings));
  },
};
