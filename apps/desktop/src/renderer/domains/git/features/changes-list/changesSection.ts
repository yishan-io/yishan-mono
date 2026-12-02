import type { GitChangeFile } from "../../changes/gitChangeSections";

/** One group of changed files in the changes list. */
export type ChangesSection = {
  id: string;
  label: string;
  files: GitChangeFile[];
};
