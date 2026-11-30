export type DiffFileChangeKind = "added" | "modified" | "deleted" | "renamed";

/** One file of a multi-file diff. */
export type FileDiffEntry = {
  path: string;
  oldContent: string;
  newContent: string;
  changeKind: DiffFileChangeKind;
  additions: number;
  deletions: number;
};
