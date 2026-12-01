import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { shell } from "electron";
import type { OpenExternalUrlResult } from "../../shared/contracts/desktopBridge/files";
import {
  EXTERNAL_APP_PRESETS,
  type ExternalAppId,
  findExternalAppPreset,
  getExternalAppDetectionKeys,
  isExternalAppPlatformSupported,
  isExternalAppPresetSupportedOnPlatform,
  normalizeExternalAppPlatform,
} from "../../shared/contracts/externalApps";
import { runCommandForExitCode } from "../process";

/** Builds platform-specific command candidates used to detect one installed external app preset. */
function buildExternalAppDetectionCommandCandidates(appId: ExternalAppId): string[][] {
  const normalizedPlatform = normalizeExternalAppPlatform(process.platform);
  const detectionKeys = getExternalAppDetectionKeys(appId, normalizedPlatform);

  if (normalizedPlatform === "darwin") {
    return detectionKeys.map((appName) => ["open", "-Ra", appName]);
  }

  if (normalizedPlatform === "linux") {
    return detectionKeys.map((commandName) => ["which", commandName]);
  }

  return [];
}

/** Builds platform-specific command candidates used to launch one path in one external app preset. */
function buildExternalAppCommandCandidates(path: string, appId: ExternalAppId): string[][] {
  const appPreset = findExternalAppPreset(appId);
  if (!appPreset) {
    throw new Error("Unsupported external app");
  }

  if (
    !isExternalAppPlatformSupported(process.platform) ||
    !isExternalAppPresetSupportedOnPlatform(appId, process.platform)
  ) {
    throw new Error("Opening workspace entries in external apps is not supported on this platform yet");
  }

  if (process.platform === "darwin") {
    return appPreset.darwinAppNames.map((appName) => ["open", "-a", appName, path]);
  }

  return appPreset.linuxCommands.map((commandName) => [commandName, path]);
}

/** Lists installed external-app ids that can be launched on the current host OS. */
export async function listDetectedExternalAppIds(): Promise<ExternalAppId[]> {
  if (!isExternalAppPlatformSupported(process.platform)) {
    return [];
  }

  const detectionResults = await Promise.all(
    EXTERNAL_APP_PRESETS.map(async (appPreset) => {
      for (const command of buildExternalAppDetectionCommandCandidates(appPreset.id)) {
        const exitCode = await runCommandForExitCode(command);
        if (exitCode === 0) {
          return appPreset.id;
        }
      }

      return null;
    }),
  );

  return detectionResults.filter((appId): appId is ExternalAppId => appId !== null);
}

/** Opens one path in one selected external app preset using platform-specific launch commands. */
export async function launchExternalApp(path: string, appId: ExternalAppId): Promise<void> {
  const appPreset = findExternalAppPreset(appId);
  if (!appPreset) {
    throw new Error("Unsupported external app");
  }

  for (const command of buildExternalAppCommandCandidates(path, appId)) {
    const exitCode = await runCommandForExitCode(command);
    if (exitCode === 0) {
      return;
    }
  }

  throw new Error(`Failed to open path in ${appPreset.label}`);
}

/** Opens a directory or reveals a file in the host file manager. */
export async function openInFileManager(path: string, isDirectory: boolean): Promise<void> {
  if (!isDirectory) {
    shell.showItemInFolder(path);
    return;
  }
  const error = await shell.openPath(path);
  if (error) throw new Error(error);
}

/** Opens one path with the host operating system's default application. */
export async function openInDefaultApplication(path: string): Promise<void> {
  const error = await shell.openPath(path);
  if (error) throw new Error(error);
}

const allowedProtocols = new Set(["http:", "https:", "mailto:"]);
/** Opens one validated external URL. */
export async function openExternalUrl(url: string): Promise<OpenExternalUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { opened: false, reason: "invalid-url" };
  }
  if (!allowedProtocols.has(parsed.protocol)) return { opened: false, reason: "unsupported-protocol" };
  try {
    await shell.openExternal(parsed.toString());
    return { opened: true };
  } catch {
    return { opened: false, reason: "open-failed" };
  }
}

/** Resolves a workspace entry and opens it in the selected host application. */
export async function openWorkspaceEntry(input: {
  workspaceWorktreePath: string;
  relativePath?: string;
  appId: ExternalAppId | "system-default" | "system-file-manager";
}) {
  const path = resolve(input.workspaceWorktreePath, input.relativePath ?? ".");
  if (input.appId === "system-file-manager") {
    let isDirectory = true;
    try {
      isDirectory = (await stat(path)).isDirectory();
    } catch {}
    await openInFileManager(path, isDirectory);
  } else if (input.appId === "system-default") {
    await openInDefaultApplication(path);
  } else await launchExternalApp(path, input.appId);
  return { ok: true as const };
}
