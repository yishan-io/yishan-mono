import type { TFunction } from "i18next";

export type BranchDropdownGroups = {
  localBranches: string[];
  worktreeBranches: string[];
  remoteBranches: string[];
};

export type FlatRow =
  | { type: "header"; key: string; label: string }
  | { type: "option"; key: string; value: string; label: string; indent: number; kind: "branch" | "worktree" };

export type OptionRow = FlatRow & { type: "option" };

export const ROW_HEIGHT = 36;

function matchBranch(branch: string, query: string): boolean {
  if (!query) return true;
  return branch.toLowerCase().includes(query);
}

function buildSectionRows(
  branches: string[],
  prefix: string,
  indent: number,
  kind: "branch" | "worktree",
  query: string,
): FlatRow[] {
  const filtered = query ? branches.filter((b) => matchBranch(b, query)) : branches;
  if (filtered.length === 0) {
    return [];
  }
  return filtered.map((branch) => ({
    type: "option" as const,
    key: `${prefix}-${branch}`,
    value: branch,
    label: branch,
    indent,
    kind,
  }));
}

export function buildFlatRows(
  activeSection: "local" | "remote",
  groups: BranchDropdownGroups,
  query: string,
  t: TFunction,
): FlatRow[] {
  const rows: FlatRow[] = [];
  const trimmedQuery = query.trim().toLowerCase();

  if (activeSection === "local") {
    const localRows = buildSectionRows(groups.localBranches, "local", 4, "branch", trimmedQuery);
    const worktreeRows = buildSectionRows(groups.worktreeBranches, "worktree", 4, "worktree", trimmedQuery);

    rows.push({ type: "header", key: "local-header", label: t("workspace.branches.branches") });
    if (localRows.length > 0) {
      rows.push(...localRows);
    } else {
      rows.push({
        type: "option",
        key: "local-empty",
        value: "",
        label: t("workspace.branches.emptyLocal"),
        indent: 4,
        kind: "branch",
      });
    }

    rows.push({ type: "header", key: "worktree-header", label: t("workspace.branches.worktrees") });
    if (worktreeRows.length > 0) {
      rows.push(...worktreeRows);
    } else {
      rows.push({
        type: "option",
        key: "worktree-empty",
        value: "",
        label: t("workspace.branches.emptyWorktrees"),
        indent: 4,
        kind: "worktree",
      });
    }
  } else {
    const remoteRows = buildSectionRows(groups.remoteBranches, "remote", 2, "branch", trimmedQuery);
    if (remoteRows.length > 0) {
      rows.push(...remoteRows);
    } else {
      rows.push({
        type: "option",
        key: "remote-empty",
        value: "",
        label: t("workspace.branches.emptyRemote"),
        indent: 2,
        kind: "branch",
      });
    }
  }

  return rows;
}
