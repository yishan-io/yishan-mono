import { useSelectedTab } from "@renderer/app/contracts/tabs";
import { useEffect, useRef } from "react";
import { fileSessionStore } from "../../state/fileSessionStore";
import { fileTreeStore } from "../../state/fileTreeStore";

type UseFileTreeRevealInput = {
  selectedWorkspaceId: string;
  revealFileInTree: (path: string) => void;
};

/** Reveals the selected file tab, and folders requested from elsewhere, in the file tree. */
export function useFileTreeReveal({ selectedWorkspaceId, revealFileInTree }: UseFileTreeRevealInput) {
  const selectedTab = useSelectedTab();
  const selectedFilePath = fileSessionStore((state) => state.sessions[selectedTab?.key ?? ""]?.path);
  const selectFolderInFileTreePath = fileTreeStore((state) => state.selectFolderInFileTreePath);
  const selectFolderInFileTreeRequestId = fileTreeStore((state) => state.selectFolderInFileTreeRequestId);
  const lastRevealedTabIdRef = useRef("");
  const lastAppliedFolderSelectionRequestIdRef = useRef(0);

  useEffect(() => {
    if (
      !selectedTab ||
      selectedTab.workspaceId !== selectedWorkspaceId ||
      selectedTab.kind !== "file" ||
      !selectedFilePath
    ) {
      lastRevealedTabIdRef.current = "";
      return;
    }

    if (lastRevealedTabIdRef.current === selectedTab.key) {
      return;
    }

    lastRevealedTabIdRef.current = selectedTab.key;
    revealFileInTree(selectedFilePath);
  }, [revealFileInTree, selectedTab, selectedWorkspaceId, selectedFilePath]);

  useEffect(() => {
    if (
      !selectFolderInFileTreePath ||
      selectFolderInFileTreeRequestId === lastAppliedFolderSelectionRequestIdRef.current
    ) {
      return;
    }

    lastAppliedFolderSelectionRequestIdRef.current = selectFolderInFileTreeRequestId;
    revealFileInTree(selectFolderInFileTreePath);
  }, [revealFileInTree, selectFolderInFileTreePath, selectFolderInFileTreeRequestId]);
}
