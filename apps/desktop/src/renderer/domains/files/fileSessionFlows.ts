import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { fileRpc } from "./daemon/daemonFileClient";
import {
  isAudioFile,
  isImageFile,
  isUnsupportedFileTab,
  isVideoFile,
} from "./features/file-editor/monaco/editorLanguage";
import { emitFileEntryChange } from "./fileEntryEvents";
import { type FileSession, fileSessionStore } from "./state/fileSessionStore";

export type OpenWorkspaceFileInput = {
  /** Defaults to the selected workspace. */
  workspaceId?: string;
  path: string;
  /** Open in the workspace's preview slot (replacing its current preview) unless the file is already open for real. */
  preview?: boolean;
  /** Content already read; used only when the file is not open yet. */
  content?: string;
  /** The file is git-ignored (no diff gutter). */
  isIgnored?: boolean;
};

function isMediaFile(path: string): boolean {
  return isImageFile(path) || isVideoFile(path) || isAudioFile(path);
}

/**
 * The one way to open a workspace file as a tab: media shows its player,
 * a file the editor cannot show says so, everything else opens in the editor.
 * Returns the session key (the tab id), or null when there is no workspace or path.
 */
export function openWorkspaceFile(input: OpenWorkspaceFileInput): string | null {
  const workspaceId = input.workspaceId ?? workspaceSelectionStore.getState().activeWorkspaceId;
  if (!workspaceId || !input.path.trim()) return null;
  const media = isMediaFile(input.path);
  return fileSessionStore.getState().open({
    workspaceId,
    path: input.path,
    view: media ? "media" : "file",
    preview: Boolean(input.preview),
    content: media ? undefined : input.content,
    unsupported: !media && isUnsupportedFileTab(input.path) ? "type" : undefined,
    isIgnored: input.isIgnored,
  });
}

/** Writes the editor's content to disk and marks the session saved. */
export async function saveFileSession(key: string, content: string): Promise<void> {
  const session: FileSession | undefined = fileSessionStore.getState().sessions[key];
  if (!session) return;
  try {
    await fileRpc().writeFile({ workspaceId: session.workspaceId, relativePath: session.path, content });
    fileSessionStore.getState().setContent(key, content);
    fileSessionStore.getState().markSaved(key);
  } catch (error) {
    console.error("Failed to save workspace file", error);
  }
}

/**
 * Renames the file a session shows, on disk first. The session takes the new
 * path; its tab follows in place (same pane, position and pin).
 */
export async function renameFileSession(key: string, name: string): Promise<void> {
  const session = fileSessionStore.getState().sessions[key];
  if (!session) return;
  const parent = session.path.split("/").slice(0, -1).join("/");
  const target = parent ? `${parent}/${name}` : name;
  if (target === session.path) return;
  await fileRpc().renameEntry({
    workspaceId: session.workspaceId,
    fromRelativePath: session.path,
    toRelativePath: target,
  });
  fileSessionStore.getState().renamePath(session.workspaceId, session.path, target);
}

/** A file or directory was renamed or moved: its file sessions follow, and other Domains hear of it. */
export function applyEntryRenamed(workspaceId: string, fromPath: string, toPath: string): void {
  fileSessionStore.getState().renamePath(workspaceId, fromPath, toPath);
  emitFileEntryChange({ kind: "renamed", workspaceId, fromPath, toPath });
}

/** A file or directory was deleted: its file sessions close, and other Domains hear of it. */
export function applyEntryDeleted(workspaceId: string, path: string, isDirectory: boolean): void {
  fileSessionStore.getState().removeUnderPath(workspaceId, path, isDirectory);
  emitFileEntryChange({ kind: "deleted", workspaceId, path, isDirectory });
}
