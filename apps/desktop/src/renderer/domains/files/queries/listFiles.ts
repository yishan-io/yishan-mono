import { daemonClient } from "@renderer/transport/daemon";
import type { FileEntry, FileListResult } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";

/**
 * Directory listing helpers over `file.list`. Single-purpose daemon calls (`file.read`, `file.write`,
 * `file.search`, ...) are made directly through `call`; only the listing logic below is kept here.
 */

export type FileListInput = {
  workspaceId: string;
  relativePath?: string;
  recursive?: boolean;
  includeFreshness?: boolean;
};

export type FileListBatchInput = {
  workspaceId: string;
  includeFreshness?: boolean;
  requests: Array<{
    relativePath?: string;
    recursive?: boolean;
  }>;
};

export type FileListBatchResponse = {
  results: Array<{
    request: {
      relativePath: string;
      recursive: boolean;
    };
    files: FileEntry[];
    isFresh?: boolean;
    error?: string;
  }>;
};

/** Normalizes daemon file-entry paths so directories always keep a trailing slash. */
export function normalizeDaemonFileEntries(files: FileEntry[]): FileEntry[] {
  return files.map((entry) => {
    const trimmedPath = entry.path.replace(/\\/g, "/").replace(/\/+$/, "");
    return { ...entry, path: entry.isDir ? `${trimmedPath}/` : trimmedPath };
  });
}

/** Lists one directory (recursively by default) with normalized entry paths. */
export async function listFiles({
  workspaceId,
  relativePath = "",
  recursive = true,
  includeFreshness = false,
}: FileListInput): Promise<FileListResult> {
  const params = { workspaceId, path: relativePath, recursive };
  // The daemon fills `isFresh` only when freshness was asked for.
  const response = await daemonClient.call("file.list", includeFreshness ? { ...params, includeFreshness } : params);
  return { files: normalizeDaemonFileEntries(response.files), isFresh: response.isFresh };
}

/** Lists several directories at once; a failing directory reports its error without failing the batch. */
export async function listFilesBatch({
  workspaceId,
  includeFreshness,
  requests,
}: FileListBatchInput): Promise<FileListBatchResponse> {
  const results = await Promise.all(
    requests.map(async ({ relativePath = "", recursive = false }) => {
      try {
        const snapshot = await listFiles({ workspaceId, relativePath, recursive, includeFreshness });
        return { request: { relativePath, recursive }, ...snapshot };
      } catch (error) {
        return { request: { relativePath, recursive }, files: [], error: getErrorMessage(error) };
      }
    }),
  );
  return { results };
}
