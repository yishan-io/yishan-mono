import type { GitChangeFile, GitChangeKind } from "../../changes/gitChangeSections";

export type ProjectGitChangeKind = GitChangeKind;

export type ProjectGitChangeItem = GitChangeFile;

export type ProjectGitChangesSection = {
  id: string;
  label: string;
  files: ProjectGitChangeItem[];
};
