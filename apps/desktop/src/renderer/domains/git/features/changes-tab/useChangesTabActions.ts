import { resolveWorkspaceAbsolutePath } from "@renderer/domains/files";
import type { DiffFileChangeKind, FileDiffEntry } from "@renderer/domains/files";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { call } from "@renderer/rpc";
import { useCallback } from "react";
import { normalizeGitChangePath } from "../../changes/gitChangeSections";
import { openDiff } from "../../commands/diffSessionFlows";
import type { ProjectGitChangeItem } from "../project-git-changes/ProjectGitChangesList";

type UseChangesTabActionsInput = {
  selectedWorkspaceId: string;
  selectedWorkspaceWorktreePath?: string;
  refreshChanges: () => Promise<void>;
};

export function useChangesTabActions({
  selectedWorkspaceId,
  selectedWorkspaceWorktreePath,
  refreshChanges,
}: UseChangesTabActionsInput) {
  const trackPaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await call("git.track", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const revertPaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await call("git.revert", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const unstagePaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await call("git.unstage", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const selectCommitChangedFile = useCallback(
    async (relativePath: string, commitHash?: string, targetBranch?: string) => {
      if (!selectedWorkspaceWorktreePath) {
        return;
      }
      const normalizedRelativePath = normalizeGitChangePath(relativePath);
      if (!normalizedRelativePath) {
        return;
      }

      try {
        const response = commitHash
          ? await call("git.commitDiff", {
              workspaceId: selectedWorkspaceId,
              commitHash,
              path: normalizedRelativePath,
            })
          : targetBranch
            ? await call("git.branchDiff", {
                workspaceId: selectedWorkspaceId,
                targetBranch,
                path: normalizedRelativePath,
              })
            : await call("file.diff", {
                workspaceId: selectedWorkspaceId,
                path: normalizedRelativePath,
              });

        // If the branch-comparison diff returned identical content on both sides
        // the file has no committed difference from the target branch — it is an
        // uncommitted change that exists only in the working tree. Fall back to
        // the workspace diff so the user sees the actual modifications.
        const effectiveResponse =
          targetBranch && response.oldContent === response.newContent
            ? await call("file.diff", { workspaceId: selectedWorkspaceId, path: normalizedRelativePath }).catch(
                () => response,
              )
            : response;

        openDiff({
          workspaceId: selectedWorkspaceId,
          path: normalizedRelativePath,
          changeKind: "modified",
          additions: 0,
          deletions: 0,
          oldContent: effectiveResponse.oldContent,
          newContent: effectiveResponse.newContent,
          source: commitHash
            ? { kind: "commit", commitHash }
            : targetBranch
              ? { kind: "branch", targetBranch }
              : { kind: "workspace" },
          preview: true,
        });
      } catch (error) {
        console.error("Failed to load workspace commit file diff", error);

        if (targetBranch) {
          try {
            const fallbackResponse = await call("file.diff", {
              workspaceId: selectedWorkspaceId,
              path: normalizedRelativePath,
            });
            openDiff({
              workspaceId: selectedWorkspaceId,
              path: normalizedRelativePath,
              changeKind: "modified",
              additions: 0,
              deletions: 0,
              oldContent: fallbackResponse.oldContent,
              newContent: fallbackResponse.newContent,
              source: { kind: "workspace" },
              preview: true,
            });
            return;
          } catch (fallbackError) {
            console.error("Failed to load workspace file diff fallback", fallbackError);
          }
        }

        openDiff({
          workspaceId: selectedWorkspaceId,
          path: normalizedRelativePath,
          changeKind: "modified",
          additions: 0,
          deletions: 0,
          source: { kind: "workspace" },
          preview: true,
        });
      }
    },
    [selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const selectWorkspaceFile = useCallback(
    async (file: {
      path: string;
      kind: "added" | "deleted" | "modified" | "renamed" | "untracked";
      additions: number;
      deletions: number;
    }) => {
      if (!selectedWorkspaceWorktreePath) {
        return;
      }
      const normalizedPath = normalizeGitChangePath(file.path);
      if (!normalizedPath) {
        return;
      }
      const changeKind: DiffFileChangeKind = file.kind === "untracked" ? "added" : file.kind;
      try {
        const response = await call("file.diff", {
          workspaceId: selectedWorkspaceId,
          path: normalizedPath,
        });
        openDiff({
          workspaceId: selectedWorkspaceId,
          path: normalizedPath,
          changeKind,
          additions: file.additions,
          deletions: file.deletions,
          oldContent: response.oldContent,
          newContent: response.newContent,
          source: { kind: "workspace" },
          preview: true,
        });
      } catch (error) {
        console.error("Failed to load workspace workspace diff", error);
        openDiff({
          workspaceId: selectedWorkspaceId,
          path: normalizedPath,
          changeKind,
          additions: file.additions,
          deletions: file.deletions,
          source: { kind: "workspace" },
          preview: true,
        });
      }
    },
    [selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const copyFilePath = useCallback(
    async (relativePath: string) => {
      if (!selectedWorkspaceWorktreePath) {
        return;
      }
      try {
        await writeClipboardText(resolveWorkspaceAbsolutePath(selectedWorkspaceWorktreePath, relativePath));
      } catch (error) {
        console.error("Failed to copy workspace file path", error);
      }
    },
    [selectedWorkspaceWorktreePath],
  );

  const copyRelativeFilePath = useCallback(async (relativePath: string) => {
    try {
      await writeClipboardText(relativePath);
    } catch (error) {
      console.error("Failed to copy workspace relative file path", error);
    }
  }, []);

  const viewAllDiffs = useCallback(
    async (files: ProjectGitChangeItem[], isCommitMode: boolean, commitHash?: string, targetBranch?: string) => {
      if (!selectedWorkspaceWorktreePath || files.length === 0) {
        return;
      }

      const diffFiles: FileDiffEntry[] = [];
      for (const file of files) {
        const normalizedPath = normalizeGitChangePath(file.path);
        if (!normalizedPath) continue;

        const changeKind: DiffFileChangeKind = file.kind === "untracked" ? "added" : (file.kind as DiffFileChangeKind);

        try {
          let response: { oldContent: string; newContent: string };
          if (isCommitMode && commitHash) {
            response = await call("git.commitDiff", {
              workspaceId: selectedWorkspaceId,
              commitHash,
              path: normalizedPath,
            });
          } else if (isCommitMode && targetBranch) {
            response = await call("git.branchDiff", {
              workspaceId: selectedWorkspaceId,
              targetBranch,
              path: normalizedPath,
            });
          } else {
            response = await call("file.diff", {
              workspaceId: selectedWorkspaceId,
              path: normalizedPath,
            });
          }

          diffFiles.push({
            path: normalizedPath,
            oldContent: response.oldContent,
            newContent: response.newContent,
            changeKind,
            additions: file.additions,
            deletions: file.deletions,
          });
        } catch (error) {
          if (targetBranch) {
            try {
              const fallbackResponse = await call("file.diff", {
                workspaceId: selectedWorkspaceId,
                path: normalizedPath,
              });
              diffFiles.push({
                path: normalizedPath,
                oldContent: fallbackResponse.oldContent,
                newContent: fallbackResponse.newContent,
                changeKind,
                additions: file.additions,
                deletions: file.deletions,
              });
            } catch (fallbackError) {
              console.error(`Failed to load diff for ${normalizedPath}`, error);
            }
          } else {
            console.error(`Failed to load diff for ${normalizedPath}`, error);
          }
        }
      }

      if (diffFiles.length === 0) return;

      const firstFile = diffFiles[0];
      if (!firstFile) return;

      openDiff({
        workspaceId: selectedWorkspaceId,
        path: `${diffFiles.length} files changed`,
        changeKind: "modified",
        additions: 0,
        deletions: 0,
        oldContent: firstFile.oldContent,
        newContent: firstFile.newContent,
        source: commitHash
          ? { kind: "commit", commitHash }
          : targetBranch
            ? { kind: "branch", targetBranch }
            : { kind: "workspace" },
        preview: true,
        files: diffFiles,
      });
    },
    [selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  return {
    trackPaths,
    revertPaths,
    unstagePaths,
    selectCommitChangedFile,
    selectWorkspaceFile,
    viewAllDiffs,
    copyFilePath,
    copyRelativeFilePath,
  };
}
