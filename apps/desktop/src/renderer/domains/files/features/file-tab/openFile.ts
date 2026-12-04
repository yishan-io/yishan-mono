import { workspaceStore } from "@renderer/domains/workspace";
import { fileSessionStore } from "../../state/fileSessionStore";
import { isAudioFile, isImageFile, isUnsupportedFileTab, isVideoFile } from "../../state/fileTypes";

export type OpenWorkspaceFileInput = {
  /** Defaults to the selected workspace. */
  workspaceId?: string;
  path: string;
  /** Open in the workspace's preview slot (replacing its current preview) unless the file is already open for real. */
  isPreview?: boolean;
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
  const workspaceId = input.workspaceId ?? workspaceStore.getState().activeWorkspaceId;
  if (!workspaceId || !input.path.trim()) return null;
  const media = isMediaFile(input.path);
  return fileSessionStore.getState().open({
    workspaceId,
    path: input.path,
    view: media ? "media" : "file",
    isPreview: Boolean(input.isPreview),
    content: media ? undefined : input.content,
    unsupported: !media && isUnsupportedFileTab(input.path) ? "type" : undefined,
    isIgnored: input.isIgnored,
  });
}
