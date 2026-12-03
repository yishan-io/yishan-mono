import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type GitChangeFile, normalizeGitChangePath } from "../../queries/changeSections";
import { readDiff } from "../../queries/readDiff";
import type { FileDiffEntry } from "../../state/diffSessionStore";
import { type DiffSource, diffSessionStore } from "../../state/diffSessionStore";

function showOpenFailed(error: unknown): void {
  console.error("Failed to read a diff", error);
  showToast({ severity: "error", title: i18n.t("files.git.openDiffFailed"), message: getErrorMessage(error) });
}

/** Reads one file's diff and opens it in the workspace's preview slot, unless it is already open for real. */
export async function openDiff(input: { workspaceId: string; path: string; source: DiffSource }): Promise<void> {
  const path = normalizeGitChangePath(input.path);
  if (!path) return;
  try {
    const { oldContent, newContent } = await readDiff({ ...input, path });
    diffSessionStore.getState().open({ ...input, path, oldContent, newContent, isPreview: true });
  } catch (error) {
    showOpenFailed(error);
  }
}

/** Opens the diffs of several files in one tab; files that cannot be read are left out. */
export async function openFilesDiff(input: {
  workspaceId: string;
  files: GitChangeFile[];
  source: DiffSource;
}): Promise<void> {
  const { workspaceId, source } = input;
  const files: FileDiffEntry[] = [];
  let failure: unknown;
  for (const { path: rawPath, kind, additions, deletions } of input.files) {
    const path = normalizeGitChangePath(rawPath);
    if (!path) continue;
    try {
      const { oldContent, newContent } = await readDiff({ workspaceId, path, source });
      files.push({
        path,
        oldContent,
        newContent,
        changeKind: kind === "untracked" ? "added" : kind,
        additions,
        deletions,
      });
    } catch (error) {
      failure = error;
    }
  }

  if (failure) showOpenFailed(failure);
  const [first] = files;
  if (!first) return;
  diffSessionStore.getState().open({
    workspaceId,
    path: `${files.length} files changed`,
    source,
    oldContent: first.oldContent,
    newContent: first.newContent,
    files,
    isPreview: true,
  });
}
