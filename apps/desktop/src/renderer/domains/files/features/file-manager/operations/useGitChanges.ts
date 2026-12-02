import {
  getProjectOfWorkspace,
  getWorkspace,
  isFolderWorkspace,
  supportsGitFeatures,
} from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { isWorkspaceNotFoundError } from "@shared/errors/getErrorMessage";
import { useEffect, useRef, useState } from "react";
import type { FileTreeGitChangeKind } from "../file-tree/types";

function normalizeGitChangeKind(kind: string): FileTreeGitChangeKind {
  if (kind === "added" || kind === "modified" || kind === "deleted" || kind === "renamed") {
    return kind;
  }

  return "modified";
}

function mergeGitChangeKinds(
  currentKind: FileTreeGitChangeKind | undefined,
  nextKind: FileTreeGitChangeKind,
): FileTreeGitChangeKind {
  if (!currentKind || currentKind === nextKind) {
    return nextKind;
  }

  if (currentKind === "deleted" || nextKind === "deleted") {
    return "deleted";
  }

  if (currentKind === "renamed" || nextKind === "renamed") {
    return "renamed";
  }

  if (currentKind === "added" || nextKind === "added") {
    return "added";
  }

  return "modified";
}

function normalizeGitChangePath(path: string): string {
  const trimmedPath = path.trim().replace(/\\/g, "/");
  if (!trimmedPath) {
    return "";
  }

  const braceRenameMatch = trimmedPath.match(/^(.*)\{[^{}]* => ([^{}]+)\}(.*)$/);
  let normalizedPath = braceRenameMatch
    ? `${braceRenameMatch[1] ?? ""}${braceRenameMatch[2] ?? ""}${braceRenameMatch[3] ?? ""}`
    : trimmedPath;

  if (normalizedPath.includes(" -> ")) {
    const renamedParts = normalizedPath.split(" -> ");
    normalizedPath = renamedParts[renamedParts.length - 1] ?? normalizedPath;
  } else if (normalizedPath.includes(" => ")) {
    const renamedParts = normalizedPath.split(" => ");
    normalizedPath = renamedParts[renamedParts.length - 1] ?? normalizedPath;
  }

  return normalizedPath
    .trim()
    .replace(/^"+|"+$/g, "")
    .replace(/^\/+|\/+$/g, "");
}

function areGitChangeMapsEqual(
  leftMap: Record<string, FileTreeGitChangeKind>,
  rightMap: Record<string, FileTreeGitChangeKind>,
): boolean {
  const leftKeys = Object.keys(leftMap);
  const rightKeys = Object.keys(rightMap);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  for (const key of leftKeys) {
    if (leftMap[key] !== rightMap[key]) {
      return false;
    }
  }

  return true;
}

/** Loads the workspace's git status; folders and non-git projects have none. */
async function loadGitChanges(workspaceId: string) {
  const workspace = getWorkspace(workspaceId);
  if (isFolderWorkspace(workspace) || !supportsGitFeatures(getProjectOfWorkspace(workspace)?.sourceType)) {
    return { staged: [], unstaged: [], untracked: [] };
  }
  return await daemonClient.call("git.listChanges", { workspaceId });
}

type UseGitChangesInput = {
  selectedWorkspaceId: string;
  selectedWorkspaceWorktreePath: string;
  isWorkspaceActive: boolean;
  gitStatusVersion: number;
};

/** Keeps file-tree git change badges synchronized with workspace git status. */
export function useGitChanges({
  selectedWorkspaceId,
  selectedWorkspaceWorktreePath,
  isWorkspaceActive,
  gitStatusVersion,
}: UseGitChangesInput) {
  const [gitChangesByPath, setGitChangesByPath] = useState<Record<string, FileTreeGitChangeKind>>({});
  const gitChangeLoadRequestIdRef = useRef(0);

  useEffect(() => {
    const requestId = gitChangeLoadRequestIdRef.current + 1;
    gitChangeLoadRequestIdRef.current = requestId;

    if (!selectedWorkspaceWorktreePath || !selectedWorkspaceId || !isWorkspaceActive) {
      setGitChangesByPath((currentMap) => (Object.keys(currentMap).length === 0 ? currentMap : {}));
      return;
    }

    void gitStatusVersion;

    let cancelled = false;
    void (async () => {
      try {
        const sections = await loadGitChanges(selectedWorkspaceId);

        if (cancelled || gitChangeLoadRequestIdRef.current !== requestId) {
          return;
        }

        const nextMap: Record<string, FileTreeGitChangeKind> = {};
        for (const file of [...sections.unstaged, ...sections.staged, ...sections.untracked]) {
          const normalizedPath = normalizeGitChangePath(file.path);
          if (!normalizedPath || normalizedPath.endsWith("/")) {
            continue;
          }

          const nextKind = normalizeGitChangeKind(file.kind);
          nextMap[normalizedPath] = mergeGitChangeKinds(nextMap[normalizedPath], nextKind);
        }

        setGitChangesByPath((currentMap) => (areGitChangeMapsEqual(currentMap, nextMap) ? currentMap : nextMap));
      } catch (error) {
        if (!isWorkspaceNotFoundError(error)) {
          console.error("Failed to load file-tree git changes", error);
        }
        if (cancelled || gitChangeLoadRequestIdRef.current !== requestId) {
          return;
        }

        setGitChangesByPath((currentMap) => (Object.keys(currentMap).length === 0 ? currentMap : {}));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isWorkspaceActive, selectedWorkspaceId, selectedWorkspaceWorktreePath, gitStatusVersion]);

  return gitChangesByPath;
}
