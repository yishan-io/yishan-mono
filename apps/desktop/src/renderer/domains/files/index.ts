/**
 * Files feature public API.
 */

export {
  loadVditorEditor,
  resolveVditorLang,
  type VditorEditorHandle,
} from "./features/file-editor/vditor/vditorEditorFacade";

export { resolveChatFilePath } from "./commands/fileCommands";
export { resolveWorkspaceAbsolutePath } from "./features/file-manager/fileTreeEntries";
export { useDetectedExternalAppIds } from "./hooks/useDetectedExternalAppIds";
export { fileTreeStore } from "./state/fileTreeStore";
export { type FileSession, fileSessionStore } from "./state/fileSessionStore";
export {
  type OpenWorkspaceFileInput,
  applyEntryDeleted,
  applyEntryRenamed,
  openWorkspaceFile,
  renameFileSession,
} from "./fileSessionFlows";

export { type FileEntryChange, subscribeFileEntryChanges } from "./fileEntryEvents";
export { fileTabKind, mediaTabKind } from "./fileTabKinds";
export { filesRightPanel } from "./rightPanel";
export { startFileSessionSync } from "./subscriptions/fileSessionSync";
export { startFileTreeEventHandlers } from "./subscriptions/fileTreeEventHandlers";
export { createNewWhiteboard } from "./commands/whiteboardCommands";

// Stable UI entry points for cross-feature composition.

export { FileSearchOverlay } from "./features/quick-open-file/FileSearchOverlay";
export {
  FILETREE_DRAG_MIME,
  extractSourcePathsFromDataTransfer,
  hasExternalFileDragIntent,
  hasInternalFileTreeDragIntent,
  parseFileTreeDragEntries,
  resolveInternalFileTreeDragEntries,
  resolveInternalFileTreeDragPaths,
  type FileTreeDragEntry,
} from "./features/file-manager/file-tree/dataTransfer";

export { getFileTreeIcon } from "./ui/fileTreeIcons";
export { FileTabIcon } from "./ui/FileTabIcon";
export { FileTree } from "./features/file-manager/file-tree";
export { buildHighlightedPathSegments, splitFilePathForDisplay } from "./ui/filePathDisplay";
export { FileEditor } from "./features/file-editor/FileEditor";

export type { DiffFileChangeKind, FileDiffEntry } from "./features/diff-viewer/diffTypes";
export { FileDiffViewer } from "./features/diff-viewer/FileDiffViewer";
export { MultiFileDiffViewer } from "./features/diff-viewer/MultiFileDiffViewer";

export { getDiffCssVariablesForPalette } from "./ui/diffTheme";

export { SYSTEM_FILE_MANAGER_APP_ID, type ExternalAppId } from "./externalApps";

export {
  isAbsoluteUrl,
  resolveRelativePath,
  toWorkspaceRelativePath,
} from "./features/markdown-preview/markdownTransform";

export { markdownService } from "./features/markdown-preview/markdownService";
export { useMarkdownStyles } from "./features/markdown-preview/markdownStyles";

export { MarkdownPreview } from "./features/markdown-preview/MarkdownPreview";
export { MermaidPortal } from "./features/markdown-preview/MermaidPortal";
export { extractMermaidBlocks } from "./features/markdown-preview/markdownPreviewDom";
