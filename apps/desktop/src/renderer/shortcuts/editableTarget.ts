/**
 * Returns true when the target is inside the repo file-tree container.
 */
export function isWithinRepoFileTree(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(target.closest('[data-testid="repo-file-tree-area"]'));
}

/** Returns true when the target is inside the repo/workspace list container. */
export function isWithinRepoWorkspaceList(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(target.closest('[data-testid="repo-workspace-list"]'));
}
