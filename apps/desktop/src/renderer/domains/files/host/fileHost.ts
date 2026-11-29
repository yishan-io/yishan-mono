import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import type { ExternalAppId, WorkspaceEntryAppId } from "../../../../shared/contracts/externalApps";
import type { ExternalClipboardReadOutcome } from "../../../../shared/contracts/rpcRequestTypes";

/** File effects through the main process: external apps, the OS clipboard and absolute-path copies. */

const WORKSPACE_FILE_PROTOCOL_URL = "yishan-file://workspace-file";

/** Opens one workspace entry (or the workspace root) in an external app. */
export async function openEntryInExternalApp(params: {
  workspaceWorktreePath: string;
  appId: WorkspaceEntryAppId;
  relativePath?: string;
}) {
  return await getDesktopHostBridge().openEntryInExternalApp(params);
}

/** Lists the external apps installed on this machine. */
export async function listDetectedExternalAppIds(): Promise<ExternalAppId[]> {
  return await getDesktopHostBridge().listDetectedExternalAppIds();
}

/** Reads file paths copied to the OS clipboard by another app. */
export async function readExternalClipboardSourcePaths() {
  return (await getDesktopHostBridge().readExternalClipboardSourcePaths()) as ExternalClipboardReadOutcome;
}

/** Copies absolute source paths into one destination directory. */
export async function copyFiles(params: { sourcePaths: string[]; destinationDirectory: string }) {
  return await getDesktopHostBridge().copyFiles(params);
}

/** Writes base64 content to one absolute path. */
export async function writeFileBase64(params: { absolutePath: string; contentBase64: string }) {
  return await getDesktopHostBridge().writeFileBase64(params);
}

/** Builds the main-process protocol URL that serves one workspace file (images, PDFs, media). */
export function buildWorkspaceFileUrl(params: { workspaceWorktreePath: string; relativePath: string }) {
  const search = new URLSearchParams({
    workspaceWorktreePath: params.workspaceWorktreePath,
    relativePath: params.relativePath,
  });
  return `${WORKSPACE_FILE_PROTOCOL_URL}?${search.toString()}`;
}
