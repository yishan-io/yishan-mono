import { useDetectedExternalAppIds } from "@renderer/domains/files";
import { useLastUsedExternalAppId } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  findExternalAppPreset,
  getExternalAppMenuEntries,
  isExternalAppPlatformSupported,
  isExternalAppPresetReliablyDetectableOnPlatform,
  isExternalAppPresetSupportedOnPlatform,
} from "../../../../shared/contracts/externalApps";

/** Derives the external-app and file-manager menu entries for the workspace context menu. */
export function useWorkspaceExternalAppMenu() {
  const { t } = useTranslation();
  const rendererPlatform = getRendererPlatform();
  const lastUsedExternalAppId = useLastUsedExternalAppId();
  const canOpenWorkspaceInExternalApp = isExternalAppPlatformSupported(rendererPlatform);
  const detectedExternalAppIds = useDetectedExternalAppIds();
  const openWorkspaceInFileManagerActionLabel =
    rendererPlatform === "win32" ? t("workspace.actions.openInExplorer") : t("workspace.actions.openInFinder");
  const lastUsedWorkspaceExternalAppPreset = lastUsedExternalAppId
    ? findExternalAppPreset(lastUsedExternalAppId)
    : null;
  const externalAppMenuEntries = useMemo(
    () =>
      detectedExternalAppIds === undefined ? [] : getExternalAppMenuEntries(rendererPlatform, detectedExternalAppIds),
    [detectedExternalAppIds, rendererPlatform],
  );
  const filteredLastUsedWorkspaceExternalAppPreset = useMemo(() => {
    if (!lastUsedWorkspaceExternalAppPreset) {
      return null;
    }

    if (!isExternalAppPresetSupportedOnPlatform(lastUsedWorkspaceExternalAppPreset.id, rendererPlatform)) {
      return null;
    }

    if (detectedExternalAppIds === undefined) {
      return null;
    }

    if (detectedExternalAppIds === null) {
      return lastUsedWorkspaceExternalAppPreset;
    }

    return detectedExternalAppIds.includes(lastUsedWorkspaceExternalAppPreset.id) ||
      !isExternalAppPresetReliablyDetectableOnPlatform(lastUsedWorkspaceExternalAppPreset.id, rendererPlatform)
      ? lastUsedWorkspaceExternalAppPreset
      : null;
  }, [detectedExternalAppIds, lastUsedWorkspaceExternalAppPreset, rendererPlatform]);
  const openWorkspaceInLastUsedExternalAppActionLabel = filteredLastUsedWorkspaceExternalAppPreset
    ? t("workspace.actions.openInExternalAppQuick", { app: filteredLastUsedWorkspaceExternalAppPreset.label })
    : "";

  return {
    canOpenWorkspaceInExternalApp,
    externalAppMenuEntries,
    lastUsedWorkspaceExternalAppPreset: filteredLastUsedWorkspaceExternalAppPreset,
    openWorkspaceInLastUsedExternalAppActionLabel,
    openWorkspaceInFileManagerActionLabel,
  };
}
