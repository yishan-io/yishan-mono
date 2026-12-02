import { useLastUsedExternalAppId } from "@renderer/domains/workspace";
import { useMemo, useState } from "react";
import {
  findExternalAppPreset,
  getExternalAppMenuEntries,
  isExternalAppPlatformSupported,
  isExternalAppPresetReliablyDetectableOnPlatform,
  isExternalAppPresetSupportedOnPlatform,
} from "../../externalApps";
import { useDetectedExternalAppIds } from "../../hooks/useDetectedExternalAppIds";

/**
 * Resolves what the file tree toolbar offers for "open in": the detected
 * external apps, the last used app (or the system file manager when that was
 * used last), and whether the platform supports it at all.
 */
export function useFileTreeExternalApps(rendererPlatform: NodeJS.Platform) {
  const canOpenInExternalApp = isExternalAppPlatformSupported(rendererPlatform);
  const lastUsedExternalAppId = useLastUsedExternalAppId();
  const [fileManagerLastUsed, setFileManagerLastUsed] = useState(false);
  const detectedExternalAppIds = useDetectedExternalAppIds();

  const lastUsedPreset = lastUsedExternalAppId ? findExternalAppPreset(lastUsedExternalAppId) : null;
  const externalAppMenuEntries = useMemo(
    () =>
      detectedExternalAppIds === undefined ? [] : getExternalAppMenuEntries(rendererPlatform, detectedExternalAppIds),
    [detectedExternalAppIds, rendererPlatform],
  );
  const lastUsedExternalAppPreset = useMemo(() => {
    if (!lastUsedPreset) {
      return null;
    }

    if (!isExternalAppPresetSupportedOnPlatform(lastUsedPreset.id, rendererPlatform)) {
      return null;
    }

    if (detectedExternalAppIds === undefined) {
      return null;
    }

    if (detectedExternalAppIds === null) {
      return lastUsedPreset;
    }

    return detectedExternalAppIds.includes(lastUsedPreset.id) ||
      !isExternalAppPresetReliablyDetectableOnPlatform(lastUsedPreset.id, rendererPlatform)
      ? lastUsedPreset
      : null;
  }, [detectedExternalAppIds, lastUsedPreset, rendererPlatform]);
  const toolbarAppPreset = fileManagerLastUsed
    ? { id: "system-file-manager", label: "Finder", iconSrc: "app-icons/finder.png" }
    : lastUsedExternalAppPreset;

  return {
    canOpenInExternalApp,
    externalAppMenuEntries,
    lastUsedExternalAppPreset,
    toolbarAppPreset,
    setFileManagerLastUsed,
  };
}
