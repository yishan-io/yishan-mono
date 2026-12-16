import type { GitChangeFile } from "@yishan-io/core/git";
import { getFolderCollapseKey } from "./changesSections";

/** How changed files are laid out: one flat list, or folders as a tree. */
export type ChangesView = "list" | "tree";

/** One shown row of a section: a folder in the tree, or a file. */
export type ChangeRowItem =
  | { kind: "dir"; key: string; name: string; depth: number; count: number; collapsed: boolean }
  | { kind: "file"; file: GitChangeFile; depth: number; dir: string };

type Folder = { name: string; path: string; folders: Map<string, Folder>; files: GitChangeFile[]; count: number };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

function fileName(path: string) {
  return path.split("/").pop() ?? path;
}

function parentPath(path: string) {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function buildTree(files: GitChangeFile[]): Folder {
  const root: Folder = { name: "", path: "", folders: new Map(), files: [], count: 0 };
  for (const file of files) {
    let folder = root;
    folder.count += 1;
    for (const part of file.path.split("/").slice(0, -1)) {
      let next = folder.folders.get(part);
      if (!next) {
        const path = folder.path ? `${folder.path}/${part}` : part;
        next = { name: part, path, folders: new Map(), files: [], count: 0 };
        folder.folders.set(part, next);
      }
      next.count += 1;
      folder = next;
    }
    folder.files.push(file);
  }
  return root;
}

/** Folds a chain of folders that only hold one folder into one row, like `cmd/server`. */
function compact(folder: Folder): Folder {
  let node = folder;
  let name = folder.name;
  while (node.files.length === 0 && node.folders.size === 1) {
    const [only] = node.folders.values();
    if (!only) break;
    name = `${name}/${only.name}`;
    node = only;
  }
  return { ...node, name };
}

function childFolders(folder: Folder) {
  return [...folder.folders.values()].map(compact).sort(byName);
}

function childFiles(folder: Folder) {
  return [...folder.files].sort((a, b) => fileName(a.path).localeCompare(fileName(b.path)));
}

function collectFiles(folder: Folder, into: GitChangeFile[]) {
  for (const child of childFolders(folder)) collectFiles(child, into);
  into.push(...childFiles(folder));
  return into;
}

function pushTreeRows(rows: ChangeRowItem[], folder: Folder, depth: number, sectionId: string, collapsed: Set<string>) {
  for (const child of childFolders(folder)) {
    const key = getFolderCollapseKey(sectionId, child.path);
    const isCollapsed = collapsed.has(key);
    rows.push({ kind: "dir", key, name: child.name, depth, count: child.count, collapsed: isCollapsed });
    if (!isCollapsed) pushTreeRows(rows, child, depth + 1, sectionId, collapsed);
  }

  for (const file of childFiles(folder)) rows.push({ kind: "file", file, depth, dir: "" });
}

/** The files in the order they are shown, so a shift-click range matches what the user sees. */
export function orderFiles(files: GitChangeFile[], view: ChangesView) {
  return view === "tree" ? collectFiles(buildTree(files), []) : files;
}

/** The rows of one section: files with their folder beside them, or a tree with folded folders left out. */
export function buildChangeRows(
  files: GitChangeFile[],
  view: ChangesView,
  sectionId: string,
  collapsed: Set<string>,
): ChangeRowItem[] {
  if (view === "list") return files.map((file) => ({ kind: "file", file, depth: 0, dir: parentPath(file.path) }));
  const rows: ChangeRowItem[] = [];
  pushTreeRows(rows, buildTree(files), 0, sectionId, collapsed);
  return rows;
}

/** Keeps the files whose path holds the filter text, ignoring case. */
export function filterFiles(files: GitChangeFile[], filter: string) {
  const needle = filter.trim().toLowerCase();
  return needle ? files.filter((file) => file.path.toLowerCase().includes(needle)) : files;
}
