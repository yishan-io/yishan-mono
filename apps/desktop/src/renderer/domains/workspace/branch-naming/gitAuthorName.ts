/**
 * The repository's git `user.name`, used by the "Git author" branch prefix. Cached per workspace
 * (it rarely changes within a session) and fetched once when several views ask at the same time.
 */
import { daemonClient } from "@renderer/transport/daemon";
import { useEffect, useState } from "react";
import { getWorkspaceByWorktreePath } from "../state/workspaceLookups";

const authorNameByWorkspaceId = new Map<string, string | null>();
const inFlightByWorkspaceId = new Map<string, Promise<string | null>>();

/** The workspace's git author name; null when git has none configured (not cached, so it is asked again). */
export async function getGitAuthorName(workspaceId: string): Promise<string | null> {
  if (authorNameByWorkspaceId.has(workspaceId)) {
    return authorNameByWorkspaceId.get(workspaceId) ?? null;
  }
  const inFlight = inFlightByWorkspaceId.get(workspaceId);
  if (inFlight) {
    return await inFlight;
  }
  const request = daemonClient.call("git.authorName", { workspaceId });
  inFlightByWorkspaceId.set(workspaceId, request);
  try {
    const authorName = (await request) ?? null;
    if (authorName !== null) {
      authorNameByWorkspaceId.set(workspaceId, authorName);
    }
    return authorName;
  } finally {
    inFlightByWorkspaceId.delete(workspaceId);
  }
}

/** The git author name of the workspace at this worktree path; "" while loading or when unknown. */
export function useGitAuthorName(worktreePath: string): string {
  const [authorName, setAuthorName] = useState("");

  useEffect(() => {
    const workspaceId = worktreePath ? getWorkspaceByWorktreePath(worktreePath)?.id : undefined;
    if (!workspaceId) {
      setAuthorName("");
      return;
    }
    let isCancelled = false;
    getGitAuthorName(workspaceId)
      .then((name) => {
        if (!isCancelled) setAuthorName(name ?? "");
      })
      .catch(() => {
        if (!isCancelled) setAuthorName("");
      });
    return () => {
      isCancelled = true;
    };
  }, [worktreePath]);

  return authorName;
}
