import { useSelectedTab } from "@renderer/app/contracts/tabs";
import { useEffect, useRef } from "react";
import { fileSessionStore } from "../../state/fileSessionStore";
import { fileTreeStore } from "../../state/fileTreeStore";

type UseRevealInput = {
  selectedWorkspaceId: string;
  revealFileInTree: (path: string) => void;
};

/** Reveals the selected file tab, and folders requested from elsewhere, in the file tree. */
export function useReveal({ selectedWorkspaceId, revealFileInTree }: UseRevealInput) {
  const selectedTab = useSelectedTab();
  const selectedFilePath = fileSessionStore((state) => state.sessions[selectedTab?.key ?? ""]?.path);
  const request = fileTreeStore((state) => state.request);
  const lastRevealedTabIdRef = useRef("");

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
    if (request?.kind !== "reveal") return;
    fileTreeStore.getState().clearRequest();
    revealFileInTree(request.path);
  }, [revealFileInTree, request]);
}
