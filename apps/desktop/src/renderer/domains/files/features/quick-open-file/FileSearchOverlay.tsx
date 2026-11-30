import { useWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { openWorkspaceFile } from "../../fileSessionFlows";
import { fileTreeStore } from "../../state/fileTreeStore";
import { FileQuickOpenDialog } from "./FileQuickOpenDialog";
import { useFileSearchController } from "./useFileSearchController";

export function FileSearchOverlay() {
  const { t } = useTranslation();
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const selectedWorkspaceWorktreePath = useWorkspace(selectedWorkspaceId)?.worktreePath?.trim() ?? "";
  const openFileSearchRequestKey = fileTreeStore((state) => state.fileSearchRequestKey);
  const expandedItemsByWorkspaceId = fileTreeStore((state) => state.expandedFileTreeItemsByWorkspaceId);

  const [lastHandledFileSearchRequestKey, setLastHandledFileSearchRequestKey] = useState(
    () => fileTreeStore.getState().fileSearchRequestKey,
  );

  const openSearchResult = useCallback(
    (path: string) => {
      if (!selectedWorkspaceId) {
        return;
      }

      if (path.endsWith("/")) {
        const directoryPath = path.replace(/\/+$/, "");
        const items = expandedItemsByWorkspaceId[selectedWorkspaceId] ?? [];
        if (!items.includes(directoryPath)) {
          fileTreeStore.getState().setExpandedFileTreeItems(selectedWorkspaceId, [...items, directoryPath]);
        }
        fileTreeStore.getState().setSelectedEntryPath(directoryPath);
        return;
      }

      if (!selectedWorkspaceWorktreePath) {
        return;
      }

      openWorkspaceFile({ workspaceId: selectedWorkspaceId, path, preview: true });
      fileTreeStore.getState().setSelectedEntryPath(path);
    },
    [selectedWorkspaceId, selectedWorkspaceWorktreePath, expandedItemsByWorkspaceId],
  );

  const {
    isFileSearchOpen,
    setIsFileSearchOpen,
    fileSearchQuery,
    setFileSearchQuery,
    selectedSearchResultIndex,
    setSelectedSearchResultIndex,
    fileSearchResults,
    handleFileSearchInputKeyDown,
    openSearchResultAndClose,
  } = useFileSearchController({
    workspaceId: selectedWorkspaceId || undefined,
    openFileSearchRequestKey,
    lastHandledFileSearchRequestKey,
    onFileSearchRequestHandled: (requestKey) => {
      setLastHandledFileSearchRequestKey(requestKey);
    },
    openSearchResult,
  });

  return (
    <FileQuickOpenDialog
      open={isFileSearchOpen}
      query={fileSearchQuery}
      selectedResultIndex={selectedSearchResultIndex}
      results={fileSearchResults}
      placeholder={t("files.search.placeholder")}
      emptyText={t("files.search.empty")}
      onClose={() => {
        setIsFileSearchOpen(false);
      }}
      onQueryChange={(nextQuery: string) => {
        setFileSearchQuery(nextQuery);
        setSelectedSearchResultIndex(0);
      }}
      onInputKeyDown={handleFileSearchInputKeyDown}
      onSelectResultIndex={setSelectedSearchResultIndex}
      onOpenResult={(path: string, index: number) => {
        setSelectedSearchResultIndex(index);
        void openSearchResultAndClose(path);
      }}
    />
  );
}
