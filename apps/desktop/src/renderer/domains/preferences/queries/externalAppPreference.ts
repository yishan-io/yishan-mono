import { EXTERNAL_APP_IDS, type ExternalAppId } from "@shared/external-apps/externalApps";
import { type Preference, toFields } from "../preference";

type ExternalAppSettings = { lastUsedId?: ExternalAppId };

/** The external app last used to open a file or folder. */
export const externalAppPreference: Preference<ExternalAppSettings> = {
  key: "externalApp",
  parse: (stored) => {
    const { lastUsedId } = toFields(stored);
    return { lastUsedId: EXTERNAL_APP_IDS.find((id) => id === lastUsedId) };
  },
};
