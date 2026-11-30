import type { DiffFileChangeKind, FileDiffEntry } from "@renderer/domains/files";
import { type DiffSource, diffSessionStore } from "../state/diffSessionStore";
import { createDiffTabPlaceholder } from "./diffTabPlaceholder";

export type OpenDiffInput = {
  workspaceId: string;
  /** The file's workspace-relative path; a multi-file diff uses its "N files changed" label. */
  path: string;
  source: DiffSource;
  changeKind: DiffFileChangeKind;
  additions: number;
  deletions: number;
  /** Content already read; without it the diff shows placeholder content until the refresh loads the real one. */
  oldContent?: string;
  newContent?: string;
  /** Set for a multi-file diff. */
  files?: FileDiffEntry[];
  /** Open in the workspace's preview slot (replacing its current preview) unless the diff is already open for real. */
  preview?: boolean;
};

/**
 * The one way to open a diff as a tab. Returns the session key (the tab id).
 */
export function openDiff(input: OpenDiffInput): string {
  const placeholder =
    input.oldContent === undefined || input.newContent === undefined
      ? createDiffTabPlaceholder({
          path: input.path,
          kind: input.changeKind,
          additions: input.additions,
          deletions: input.deletions,
        })
      : undefined;
  return diffSessionStore.getState().open({
    workspaceId: input.workspaceId,
    path: input.path,
    source: input.source,
    oldContent: input.oldContent ?? placeholder?.oldContent ?? "",
    newContent: input.newContent ?? placeholder?.newContent ?? "",
    files: input.files,
    preview: Boolean(input.preview),
  });
}
