/**
 * Files feature public API.
 */

export {
  loadVditorEditor,
  resolveVditorLang,
  type VditorEditorHandle,
} from "./features/file-editor/vditor/vditorEditorFacade";
export { type DaemonFileClient, fileRpc } from "./daemon/daemonFileClient";
export { openEntryInExternalApp } from "./host/fileHost";
export { resolveChatFilePath } from "./commands/fileCommands";
export { resolveWorkspaceAbsolutePath } from "./features/file-manager/fileTreeEntries";
export { useDetectedExternalAppIds } from "./hooks/useDetectedExternalAppIds";
export { fileTreeStore } from "./state/fileTreeStore";
export { fileTabContentStore } from "./state/fileTabContentStore";
export { createNewWhiteboard } from "./commands/whiteboardCommands";
export {
  markFileTabSaved,
  updateFileTabContent,
} from "./commands/fileTabContentCommands";

// Stable UI entry points for cross-feature composition.

export { FileSearchOverlay } from "./features/quick-open-file/FileSearchOverlay";
export { FileManagerView } from "./features/file-manager/FileManagerView";
export {
  FILETREE_DRAG_MIME,
  extractSourcePathsFromDataTransfer,
  hasExternalFileDragIntent,
  hasInternalFileTreeDragIntent,
  resolveInternalFileTreeDragEntries,
  resolveInternalFileTreeDragPaths,
  type FileTreeDragEntry,
} from "./features/file-manager/file-tree/dataTransfer";
export { getFileTreeIcon } from "./ui/fileTreeIcons";
export { FileTree } from "./features/file-manager/file-tree";
export { buildHighlightedPathSegments, splitFilePathForDisplay } from "./ui/filePathDisplay";
export { FileEditor } from "./features/file-editor/FileEditor";
export { AudioPreview } from "./features/file-editor/AudioPreview";
export { ImagePreview } from "./features/file-editor/ImagePreview";
export { UnsupportedFileView } from "./features/file-editor/UnsupportedFileView";
export { VideoPreview } from "./features/file-editor/VideoPreview";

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
export { createFileTabPlaceholder } from "./features/file-editor/fileTabPlaceholder";
