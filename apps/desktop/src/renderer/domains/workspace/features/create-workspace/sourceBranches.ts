import type { BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";

/** Deduplicates and sorts branch names with preferred branches (main, master) first. */
export function sortBranches(values: string[]): string[] {
  const normalizedValues = Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
  const preferredBranchOrder = new Map<string, number>([
    ["main", 0],
    ["master", 1],
    ["origin/main", 0],
    ["origin/master", 1],
  ]);

  return normalizedValues.sort((left, right) => {
    const leftRank = preferredBranchOrder.get(left);
    const rightRank = preferredBranchOrder.get(right);
    if (leftRank !== undefined || rightRank !== undefined) {
      return (leftRank ?? Number.MAX_SAFE_INTEGER) - (rightRank ?? Number.MAX_SAFE_INTEGER);
    }

    return left.localeCompare(right);
  });
}

/** Groups flat branch list into local, worktree, and remote categories. */
export function groupSourceBranches(input: {
  branches: string[];
  localBranches?: string[];
  remoteBranches?: string[];
  worktreeBranches?: string[];
}): BranchDropdownGroups {
  const hasExplicitGroups = Boolean(input.localBranches || input.remoteBranches || input.worktreeBranches);
  if (hasExplicitGroups) {
    return {
      localBranches: sortBranches(input.localBranches ?? []),
      worktreeBranches: sortBranches(input.worktreeBranches ?? []),
      remoteBranches: sortBranches(input.remoteBranches ?? []),
    };
  }

  const localBranches: string[] = [];
  const worktreeBranches: string[] = [];
  const remoteBranches: string[] = [];

  for (const branch of input.branches) {
    const normalizedBranch = branch.trim();
    if (!normalizedBranch) {
      continue;
    }
    if (normalizedBranch.includes("/") && !normalizedBranch.startsWith("origin/")) {
      worktreeBranches.push(normalizedBranch);
      continue;
    }
    if (normalizedBranch.startsWith("origin/")) {
      remoteBranches.push(normalizedBranch);
      continue;
    }
    localBranches.push(normalizedBranch);
  }

  return {
    localBranches: sortBranches(localBranches),
    worktreeBranches: sortBranches(worktreeBranches),
    remoteBranches: sortBranches(remoteBranches),
  };
}

/**
 * Resolves source-branch options and default selection.
 * Prefers `main/master` when available, but uses `repoDefaultBranch` when branch data is unavailable.
 */
export function sourceBranchOptions(
  branches: string[],
  repoDefaultBranch: string,
): { options: string[]; preferred: string } {
  const uniqueBranches = Array.from(new Set(branches.map((branch) => branch.trim()).filter(Boolean)));
  const normalizedRepoDefaultBranch = repoDefaultBranch.trim();
  const primaryBranch = normalizedRepoDefaultBranch === "master" ? "master" : "main";
  const secondaryBranch = primaryBranch === "main" ? "master" : "main";
  if (uniqueBranches.length === 0) {
    const fallbackBranch = normalizedRepoDefaultBranch || primaryBranch;
    return {
      options: [fallbackBranch],
      preferred: fallbackBranch,
    };
  }

  const preferredCandidates = [primaryBranch, secondaryBranch, normalizedRepoDefaultBranch];
  const preferred =
    preferredCandidates.find((candidate) => candidate && uniqueBranches.includes(candidate)) ?? uniqueBranches[0] ?? "";

  return {
    options: uniqueBranches,
    preferred,
  };
}
