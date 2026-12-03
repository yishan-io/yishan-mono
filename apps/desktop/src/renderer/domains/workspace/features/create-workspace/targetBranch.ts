/**
 * Normalizes one branch candidate into a git-branch-friendly name.
 */
export function toBranchName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/\/{2,}/g, "/")
    .replace(/^[-/]+|[-/]+$/g, "")
    .slice(0, 64)
    .replace(/[-/]+$/g, "");
}

/**
 * Returns one suggested branch name from workspace name and configured prefix.
 */
export function suggestTargetBranch(workspaceName: string, branchPrefix: string): string {
  const normalizedWorkspaceName = workspaceName.trim();
  if (!normalizedWorkspaceName) {
    return branchPrefix;
  }

  return toBranchName(`${branchPrefix}${normalizedWorkspaceName}`);
}

/**
 * Returns true when branch input is only the configured prefix placeholder.
 */
export function isOnlyPrefix(branchName: string, branchPrefix: string): boolean {
  const normalizedBranchName = branchName.trim();
  const normalizedBranchPrefix = branchPrefix.trim();
  if (!normalizedBranchPrefix) {
    return false;
  }

  return (
    normalizedBranchName === normalizedBranchPrefix ||
    normalizedBranchName === normalizedBranchPrefix.replace(/\/+$/g, "")
  );
}

/**
 * Resolves the final branch name used for workspace creation.
 * Manual non-prefix branch values win; otherwise derives from workspace name and prefix.
 */
export function resolveTargetBranch(input: {
  workspaceName: string;
  branchInput: string;
  branchPrefix: string;
}): string {
  const normalizedWorkspaceName = input.workspaceName.trim();
  if (!normalizedWorkspaceName) {
    return "";
  }

  const normalizedBranchInput = input.branchInput.trim();
  const hasManualNonPrefixBranch =
    normalizedBranchInput.length > 0 && !isOnlyPrefix(normalizedBranchInput, input.branchPrefix);
  return hasManualNonPrefixBranch
    ? normalizedBranchInput
    : suggestTargetBranch(normalizedWorkspaceName, input.branchPrefix);
}
