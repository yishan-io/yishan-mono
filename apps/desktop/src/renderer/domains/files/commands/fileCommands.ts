import { daemonClient } from "@renderer/transport/daemon";
import { isFileNotFoundError } from "@shared/errors/getErrorMessage";

/**
 * Resolves one path referenced in chat to a real workspace file.
 *
 * The agent sometimes emits paths that are not real relative to the workspace
 * root (e.g. it says `db/index.ts` while the file is at `src/db/index.ts`).
 * Resolution order:
 * 1. exact read at the given relative path;
 * 2. daemon file search, keeping only candidates whose path ends with the
 *    referenced path — a unique candidate is opened (verified by reading it).
 * Returns `not-found` when the path cannot be resolved unambiguously, and
 * `unavailable` for transient daemon/network failures (never guess a path for
 * those).
 */
export type ChatFileResolution =
  | { status: "found"; path: string; content: string }
  | { status: "not-found" }
  | { status: "unavailable" };

export async function resolveChatFilePath(params: {
  workspaceId: string;
  relativePath: string;
}): Promise<ChatFileResolution> {
  try {
    const response = await daemonClient.call("file.read", {
      workspaceId: params.workspaceId,
      path: params.relativePath,
    });
    return { status: "found", path: params.relativePath, content: response.content };
  } catch (error) {
    if (!isFileNotFoundError(error)) {
      return { status: "unavailable" };
    }
  }

  try {
    const results = await daemonClient.call("file.search", {
      workspaceId: params.workspaceId,
      query: params.relativePath,
      limit: 100,
      includeDirectories: false,
    });
    const normalizedRelativePath = params.relativePath.toLowerCase();
    const candidates = results.filter((result) => result.path.toLowerCase().endsWith(normalizedRelativePath));
    if (candidates.length !== 1) {
      return { status: "not-found" };
    }

    const candidate = candidates[0];
    if (!candidate) {
      return { status: "not-found" };
    }
    const response = await daemonClient.call("file.read", { workspaceId: params.workspaceId, path: candidate.path });
    return { status: "found", path: candidate.path, content: response.content };
  } catch {
    return { status: "unavailable" };
  }
}
