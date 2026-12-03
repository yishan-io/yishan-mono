/** The external apps a workspace can be opened in; UI must not import shared contracts itself (R1b). */
export {
  SYSTEM_FILE_MANAGER_APP_ID,
  findExternalAppPreset,
  getExternalAppMenuEntries,
  isExternalAppPlatformSupported,
  isExternalAppPresetReliablyDetectableOnPlatform,
  isExternalAppPresetSupportedOnPlatform,
  type ExternalAppId,
  type ExternalAppPreset,
} from "@shared/contracts/externalApps";
