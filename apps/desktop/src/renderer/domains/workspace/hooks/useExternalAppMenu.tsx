import { Box } from "@mui/material";
import { externalAppPreference, usePreference } from "@renderer/domains/preferences";
import { getRendererPlatform } from "@renderer/platform/platform";
import type { ContextMenuEntry } from "@renderer/ui/common/ContextMenu";
import {
  type ExternalAppId,
  type ExternalAppPreset,
  findExternalAppPreset,
  getExternalAppMenuEntries,
  isExternalAppPlatformSupported,
  isExternalAppPresetReliablyDetectableOnPlatform,
  isExternalAppPresetSupportedOnPlatform,
} from "@shared/external-apps/externalApps";
import { useDetectedExternalAppIds } from "./useDetectedExternalAppIds";

type ExternalAppMenu = {
  /** Whether this platform can open external apps at all. */
  isSupported: boolean;
  /** Menu entries of the apps found on this machine. */
  items: ContextMenuEntry[];
  /** The app used last, when it is still available. */
  lastUsed: ExternalAppPreset | null;
};

/** The external apps to offer on this machine, as menu entries that call `onOpen`. */
export function useExternalAppMenu(onOpen: (appId: ExternalAppId) => void): ExternalAppMenu {
  const platform = getRendererPlatform();
  const isSupported = isExternalAppPlatformSupported(platform);
  const lastUsedId = usePreference(externalAppPreference)?.lastUsedId;
  // undefined while detecting; null when detection failed, which offers every app.
  const detectedIds = useDetectedExternalAppIds();

  if (!isSupported || detectedIds === undefined) return { isSupported, items: [], lastUsed: null };

  const toItems = (appId: ExternalAppId): ContextMenuEntry[] => {
    const preset = findExternalAppPreset(appId);
    if (!preset) return [];
    return [
      { id: preset.id, label: preset.label, icon: <AppIcon src={preset.iconSrc} />, onSelect: () => onOpen(preset.id) },
    ];
  };
  const items = getExternalAppMenuEntries(platform, detectedIds).flatMap((entry): ContextMenuEntry[] =>
    entry.kind === "app"
      ? toItems(entry.appId)
      : [
          {
            id: `group-${entry.id}`,
            label: entry.label,
            icon: <AppIcon src={entry.iconSrc} />,
            items: entry.appIds.flatMap(toItems),
          },
        ],
  );
  const isAvailable =
    lastUsedId &&
    isExternalAppPresetSupportedOnPlatform(lastUsedId, platform) &&
    (detectedIds === null ||
      detectedIds.includes(lastUsedId) ||
      !isExternalAppPresetReliablyDetectableOnPlatform(lastUsedId, platform));

  return { isSupported, items, lastUsed: isAvailable ? findExternalAppPreset(lastUsedId) : null };
}

function AppIcon({ src }: { src: string }) {
  return <Box component="img" src={src} alt="" sx={{ width: 16, height: 16 }} />;
}
