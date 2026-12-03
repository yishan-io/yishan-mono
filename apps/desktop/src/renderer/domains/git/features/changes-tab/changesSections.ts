import { LuMinus, LuPlus } from "react-icons/lu";
import type { GitChangeFile } from "../../queries/changeSections";

/** One group of changed files in the changes list. */
export type ChangesSection = {
  id: string;
  label: string;
  files: GitChangeFile[];
};

export type FolderGroup = {
  folder: string;
  files: GitChangeFile[];
};

/** Groups changed files by parent folder so list rows stay compact. */
export function groupByFolder(files: GitChangeFile[]): FolderGroup[] {
  const groups = new Map<string, GitChangeFile[]>();

  for (const file of files) {
    const pathParts = file.path.split("/");
    const folder = pathParts.length > 1 ? pathParts.slice(0, -1).join("/") : ".";
    const current = groups.get(folder) ?? [];
    current.push(file);
    groups.set(folder, current);
  }

  return [...groups.entries()].map(([folder, folderFiles]) => ({
    folder,
    files: folderFiles,
  }));
}

/** Returns whether one drag/drop move between sections maps to a valid git action. */
export function canMoveFileBetweenSections(sourceSectionId: string, targetSectionId: string) {
  if (sourceSectionId === targetSectionId) {
    return false;
  }

  if (targetSectionId === "staged") {
    return sourceSectionId !== "staged";
  }

  return sourceSectionId === "staged";
}

/** Builds one stable selection key from section and path values. */
export function getFileSelectionKey(sectionId: string, path: string) {
  return `${sectionId}::${path}`;
}

/** Builds one stable collapse key for a folder group inside a section. */
export function getFolderCollapseKey(sectionId: string, folder: string) {
  return `${sectionId}::${folder}`;
}

/** The stage or unstage action of one section. */
export function getTrackAction(sectionId: string) {
  return sectionId === "staged"
    ? { action: "unstage" as const, Icon: LuMinus }
    : { action: "stage" as const, Icon: LuPlus };
}

/** The name of one section's destructive restore action; null when it has none. */
export function getRestoreAction(sectionId: string) {
  if (sectionId === "staged") return null;
  return sectionId === "untracked" ? "discard" : "revert";
}
