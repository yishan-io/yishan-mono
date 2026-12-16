export { createNewWhiteboard } from "./features/file-editor/excalidraw/createWhiteboard";
export { FileEditor } from "./features/file-editor/FileEditor";
export {
  loadVditorEditor,
  resolveVditorLang,
  type VditorEditorHandle,
} from "./features/file-editor/vditor/vditorEditorFacade";

export { FileTree } from "./features/file-manager/file-tree";
export {
  extractSourcePathsFromDataTransfer,
  FILETREE_DRAG_MIME,
  type FileTreeDragEntry,
  hasExternalFileDragIntent,
  hasInternalFileTreeDragIntent,
  parseFileTreeDragEntries,
  resolveInternalFileTreeDragEntries,
  resolveInternalFileTreeDragPaths,
} from "./features/file-manager/file-tree/dataTransfer";

export { filesRightPanel } from "./features/file-manager/filesRightPanel";
export { resolveWorkspaceAbsolutePath } from "./features/file-manager/fileTreePaths";
export { fileTabKind, mediaTabKind } from "./features/file-tab/fileTabKinds";
export { type OpenWorkspaceFileInput, openWorkspaceFile } from "./features/file-tab/openFile";
export { MarkdownPreview } from "./features/markdown-preview/MarkdownPreview";
export { MermaidPortal } from "./features/markdown-preview/MermaidPortal";
export { parseMarkdownToHtml } from "./features/markdown-preview/markdownParser";
export { useMarkdownStyles } from "./features/markdown-preview/markdownStyles";
export {
  isAbsoluteUrl,
  resolveRelativePath,
  toWorkspaceRelativePath,
} from "./features/markdown-preview/markdownTransform";

export { extractMermaidBlocks } from "./features/markdown-preview/mermaidBlocks";
export { MarkdownSettingsView } from "./features/markdown-settings/MarkdownSettingsView";
export { QuickOpen } from "./features/quick-open-file/QuickOpen";
export { emitFileEntryChange, type FileEntryChange, subscribeFileEntryChanges } from "./mutations/entryChanges";
export { type FileSession, fileSessionStore } from "./state/fileSessionStore";
export { fileTreeStore } from "./state/fileTreeStore";
export { type PathSession, type PathSessionActions, pathSessionActions, takePreviewSlot } from "./state/pathSessions";
export { quickOpenStore } from "./state/quickOpenStore";
export { startFileSessionSync } from "./subscriptions/fileSessionSync";
export { startPathSessionSync } from "./subscriptions/pathSessionSync";
