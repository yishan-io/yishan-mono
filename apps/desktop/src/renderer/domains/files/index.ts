export {
  loadVditorEditor,
  resolveVditorLang,
  type VditorEditorHandle,
} from "./features/file-editor/vditor/vditorEditorFacade";

export { resolveWorkspaceAbsolutePath } from "./features/file-manager/fileTreePaths";
export { fileTreeStore } from "./state/fileTreeStore";
export { quickOpenStore } from "./state/quickOpenStore";
export { type FileSession, fileSessionStore } from "./state/fileSessionStore";
export { type OpenWorkspaceFileInput, openWorkspaceFile } from "./features/file-tab/openFile";

export { type FileEntryChange, emitFileEntryChange, subscribeFileEntryChanges } from "./mutations/entryChanges";
export { fileTabKind, mediaTabKind } from "./features/file-tab/fileTabKinds";
export { filesRightPanel } from "./features/file-manager/filesRightPanel";
export { startFileSessionSync } from "./subscriptions/fileSessionSync";
export { createNewWhiteboard } from "./features/file-editor/excalidraw/createWhiteboard";

export { QuickOpen } from "./features/quick-open-file/QuickOpen";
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

export { FileTree } from "./features/file-manager/file-tree";
export { MarkdownSettingsView } from "./features/markdown-settings/MarkdownSettingsView";
export { FileEditor } from "./features/file-editor/FileEditor";

export {
  isAbsoluteUrl,
  resolveRelativePath,
  toWorkspaceRelativePath,
} from "./features/markdown-preview/markdownTransform";

export { parseMarkdownToHtml } from "./features/markdown-preview/markdownParser";
export { useMarkdownStyles } from "./features/markdown-preview/markdownStyles";

export { MarkdownPreview } from "./features/markdown-preview/MarkdownPreview";
export { MermaidPortal } from "./features/markdown-preview/MermaidPortal";
export { extractMermaidBlocks } from "./features/markdown-preview/mermaidBlocks";

export { type PathSession, type PathSessionActions, pathSessionActions, takePreviewSlot } from "./state/pathSessions";
export { startPathSessionSync } from "./subscriptions/pathSessionSync";
