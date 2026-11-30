import type { WorkspacePullRequestRecord } from "@shared/contracts/generated/daemon";

/** Workspace Domain helpers over the daemon's generated types (`@shared/contracts/generated/daemon`). */

/** Normalizes one worktree path for the path → workspace id cache keys. */
export function normalizeWorktreePath(worktreePath: string): string {
  const trimmedPath = worktreePath.trim();
  if (!trimmedPath) {
    return "";
  }

  const slashNormalizedPath = trimmedPath.replace(/\\/g, "/");
  if (slashNormalizedPath === "/") {
    return "/";
  }

  return slashNormalizedPath.replace(/\/+$/, "");
}

/** One pull request the daemon recorded for a workspace (PR history), with its metadata parsed. */
export type DaemonWorkspacePullRequestRecord = Omit<WorkspacePullRequestRecord, "metadata" | "state"> & {
  /** The daemon stores the state as a string; the PR tracker only writes these three. */
  state: "open" | "closed" | "merged";
  metadata: Record<string, unknown> | null;
};

/** Parses a recorded pull request's JSON metadata snapshot and narrows its state. */
export function toPullRequestRecord(row: WorkspacePullRequestRecord): DaemonWorkspacePullRequestRecord {
  return {
    ...row,
    state: row.state as DaemonWorkspacePullRequestRecord["state"],
    metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : null,
  };
}
