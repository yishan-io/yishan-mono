/**
 * Tells the Domains that render worktree contents (file tree, git) that what they show for some
 * worktrees may be stale, e.g. after the daemon starts watching newly opened worktrees. Workspace
 * owns the fact; files and git subscribe and reload, so workspace never reaches into their stores.
 */

type Listener = (worktreePaths: string[]) => void;

const listeners = new Set<Listener>();

/** Marks the views of these worktrees as stale. */
export function invalidateWorkspaceViews(worktreePaths: string[]): void {
  for (const listener of listeners) {
    listener(worktreePaths);
  }
}

/** Subscribes to view invalidation. Returns the teardown. */
export function subscribeWorkspaceViewInvalidation(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
