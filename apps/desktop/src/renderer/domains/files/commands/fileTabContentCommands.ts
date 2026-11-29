import { promoteTemporaryTab, setFileTabDirty } from "@renderer/domains/workbench";
import { fileTabContentStore } from "../state/fileTabContentStore";

/**
 * Files commands that own editable file tab content (desktop6-adjust.md W6
 * task 16). The Workbench tab descriptor keeps only the file path and the
 * dirty presentation flag; content, saved content, deletion, and unsupported
 * metadata live here in the Files module.
 */

/** Updates editable content for one file tab and syncs the tab dirty flag. */
export function updateFileTabContent(tabId: string, content: string): void {
  const isDirty = fileTabContentStore.getState().updateContent(tabId, content);
  if (isDirty !== null) {
    setFileTabDirty(tabId, isDirty);
  }
  if (isDirty) {
    promoteTemporaryTab(tabId);
  }
}

/** Marks one file tab saved by syncing saved content and clearing the dirty flag. */
export function markFileTabSaved(tabId: string): void {
  const isDirty = fileTabContentStore.getState().markSaved(tabId);
  if (isDirty !== null) {
    setFileTabDirty(tabId, isDirty);
  }
}
