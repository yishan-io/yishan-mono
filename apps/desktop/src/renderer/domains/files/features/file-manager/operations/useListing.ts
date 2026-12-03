import { useWorkspaces, workspaceStore } from "@renderer/domains/workspace";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import type { WorkspaceFileEntry } from "@shared/contracts/rpcRequestTypes";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fileTreeStore } from "../../../state/fileTreeStore";
import { FileTreeRefreshCancelledError, FileTreeRefreshRuntime, type FileTreeSnapshot } from "./fileTreeRefreshRuntime";

const EMPTY_PATHS: string[] = [];

function mapWorkspaceEntryPaths(entries: WorkspaceFileEntry[]): string[] {
  return entries.map((entry) => entry.path).sort((left, right) => left.localeCompare(right));
}

function mapIgnoredWorkspaceEntryPaths(entries: WorkspaceFileEntry[]): string[] {
  return entries
    .filter((entry) => entry.isIgnored)
    .map((entry) => entry.path)
    .sort((left, right) => left.localeCompare(right));
}

function getIdentity(workspace: WorkspaceRecord | undefined) {
  return workspace?.localPath
    ? JSON.stringify([
        workspace.id,
        workspace.localPath,
        workspace.nodeId,
        workspace.organizationId,
        workspace.projectId,
        workspace.createdAt,
      ])
    : "";
}

/** Owns listing lifecycle and restores only accepted fresh identity-specific snapshots. */
export function useListing() {
  const selectedWorkspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaces();
  const workspace = workspaces.find((candidate) => candidate.id === selectedWorkspaceId);
  const selectedWorkspaceWorktreePath = workspace?.localPath ?? "";
  const identity = getIdentity(workspace);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new workspace identity gets a fresh runtime holder.
  const runtime = useMemo<{ current: FileTreeRefreshRuntime | null }>(() => ({ current: null }), [identity]);
  const isCurrentListing = useCallback(() => runtime.current !== null, [runtime]);
  const cache = useRef(new Map<string, FileTreeSnapshot>());
  const [visible, setVisible] = useState<{ identity: string; entries: WorkspaceFileEntry[] }>({
    identity: "",
    entries: [],
  });

  useLayoutEffect(() => {
    if (!identity) {
      runtime.current = null;
      setVisible({ identity, entries: [] });
      return;
    }
    const listing = new FileTreeRefreshRuntime({
      identity,
      workspaceId: selectedWorkspaceId ?? "",
      snapshot: cache.current.get(identity),
      expandedPaths: fileTreeStore.getState().expandedFileTreeItemsByWorkspaceId[selectedWorkspaceId ?? ""] ?? [],
      publish: (entries) => setVisible({ identity, entries }),
      cache: (snapshot) => {
        if (snapshot) cache.current.set(identity, snapshot);
        else cache.current.delete(identity);
      },
    });
    runtime.current = listing;
    setVisible({ identity, entries: listing.entries });
    const unsubscribe = fileTreeStore.subscribe((state, previous) => {
      const paths = state.fileTreeChangedRelativePathsByWorktreePath[selectedWorkspaceWorktreePath];
      if (
        state.fileTreeRefreshVersion !== previous.fileTreeRefreshVersion ||
        paths !== previous.fileTreeChangedRelativePathsByWorktreePath[selectedWorkspaceWorktreePath]
      ) {
        // fire-and-forget: synchronously merge every event before React can batch renders.
        void listing.refresh(paths ?? EMPTY_PATHS);
      }
    });
    return () => {
      unsubscribe();
      listing.dispose();
      runtime.current = null;
    };
  }, [identity, selectedWorkspaceId, selectedWorkspaceWorktreePath, runtime]);

  useEffect(() => {
    const identities = new Set(workspaces.map(getIdentity));
    for (const key of cache.current.keys()) if (!identities.has(key)) cache.current.delete(key);
  }, [workspaces]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new workspace identity refreshes its fresh runtime.
  useEffect(() => {
    // fire-and-forget: runtime logs failures and handles the returned rejection.
    void runtime.current?.refresh(
      fileTreeStore.getState().fileTreeChangedRelativePathsByWorktreePath[selectedWorkspaceWorktreePath] ?? EMPTY_PATHS,
    );
  }, [identity, selectedWorkspaceWorktreePath, runtime]);

  const refresh = useCallback(() => {
    const promise = (runtime.current?.refresh() ?? Promise.reject(new FileTreeRefreshCancelledError())).then(
      () => undefined,
    );
    // fire-and-forget callers are safe; awaiters still receive the failure.
    promise.catch(() => undefined);
    return promise;
  }, [runtime]);
  const ensurePathLoaded = useCallback(
    (path: string) => {
      const promise = runtime.current?.ensurePathLoaded(path) ?? Promise.reject(new FileTreeRefreshCancelledError());
      // fire-and-forget callers are safe; runtime logs real errors, awaiters retain rejection.
      promise.catch(() => undefined);
      return promise;
    },
    [runtime],
  );
  const repoEntries = visible.identity === identity ? visible.entries : [];
  const repoFiles = useMemo(() => mapWorkspaceEntryPaths(repoEntries), [repoEntries]);
  const ignoredRepoPaths = useMemo(() => mapIgnoredWorkspaceEntryPaths(repoEntries), [repoEntries]);
  return {
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    repoEntries,
    repoFiles,
    ignoredRepoPaths,
    refresh,
    ensurePathLoaded,
    isCurrentListing,
  };
}
