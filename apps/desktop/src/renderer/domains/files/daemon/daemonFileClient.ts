import { type DaemonCall, call } from "@renderer/rpc";
import type { FileEntry, FileReadResult, FileSearchResult, GitDiffContent } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";

/**
 * File Domain inputs and results (desktop7 Phase 25). The daemon's own shapes are the generated
 * types of the Go method table; the types here are the Domain's call surface over them.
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

export type FileSearchInput = {
  workspaceId: string;
  query: string;
  limit?: number;
  includeDirectories?: boolean;
};

export type FileReadInput = {
  workspaceId: string;
  relativePath: string;
};

export type FileWriteInput = {
  workspaceId: string;
  relativePath: string;
  content: string;
};

export type FileCreateFolderInput = {
  workspaceId: string;
  relativePath: string;
};

export type FileRenameInput = {
  workspaceId: string;
  fromRelativePath: string;
  toRelativePath: string;
};

export type FileDeleteInput = {
  workspaceId: string;
  relativePath: string;
};

export type FileListResponse = {
  files: FileEntry[];
  isFresh?: boolean;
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

export type FileWriteResponse = {
  ok: true;
  written: number;
};

export type FileMutationOkResponse = {
  ok: true;
};

/** Normalizes daemon file-entry paths so directories always keep a trailing slash. */
function normalizeDaemonFileEntries(files: FileEntry[]): FileEntry[] {
  return files.map((entry) => {
    const trimmedPath = entry.path.replace(/\\/g, "/").replace(/\/+$/, "");
    return { ...entry, path: entry.isDir ? `${trimmedPath}/` : trimmedPath };
  });
}

/** File namespace methods for the daemon RPC client. Inputs and results are trusted as typed. */
export class DaemonFileClient {
  constructor(private readonly invoke: DaemonCall) {}

  async listFiles({
    workspaceId,
    relativePath = "",
    recursive = true,
    includeFreshness = false,
  }: FileListInput): Promise<FileListResponse> {
    const params = { workspaceId, path: relativePath, recursive };
    // The daemon fills `isFresh` only when freshness was asked for.
    const response = await this.invoke("file.list", includeFreshness ? { ...params, includeFreshness } : params);
    return { files: normalizeDaemonFileEntries(response.files), isFresh: response.isFresh };
  }

  async listFilesBatch({
    workspaceId,
    includeFreshness,
    requests,
  }: FileListBatchInput): Promise<FileListBatchResponse> {
    const results = await Promise.all(
      requests.map(async ({ relativePath = "", recursive = false }) => {
        try {
          const snapshot = await this.listFiles({ workspaceId, relativePath, recursive, includeFreshness });
          return { request: { relativePath, recursive }, ...snapshot };
        } catch (error) {
          return { request: { relativePath, recursive }, files: [], error: getErrorMessage(error) };
        }
      }),
    );
    return { results };
  }

  async searchFiles({
    workspaceId,
    query,
    limit = 100,
    includeDirectories = false,
  }: FileSearchInput): Promise<FileSearchResult[]> {
    if (!query) return [];
    return this.invoke("file.search", { workspaceId, query, limit, includeDirectories });
  }

  readFile({ workspaceId, relativePath }: FileReadInput): Promise<FileReadResult> {
    return this.invoke("file.read", { workspaceId, path: relativePath });
  }

  async writeFile({ workspaceId, relativePath, content }: FileWriteInput): Promise<FileWriteResponse> {
    const written = await this.invoke("file.write", { workspaceId, path: relativePath, content });
    return { ok: true, written };
  }

  async createFolder({ workspaceId, relativePath }: FileCreateFolderInput): Promise<FileMutationOkResponse> {
    await this.invoke("file.mkdir", { workspaceId, path: relativePath, parents: true });
    return { ok: true };
  }

  async renameEntry({
    workspaceId,
    fromRelativePath,
    toRelativePath,
  }: FileRenameInput): Promise<FileMutationOkResponse> {
    await this.invoke("file.move", { workspaceId, fromPath: fromRelativePath, toPath: toRelativePath });
    return { ok: true };
  }

  async deleteEntry({ workspaceId, relativePath }: FileDeleteInput): Promise<FileMutationOkResponse> {
    await this.invoke("file.delete", { workspaceId, path: relativePath, recursive: true });
    return { ok: true };
  }

  readDiff({ workspaceId, relativePath }: FileReadInput): Promise<GitDiffContent> {
    return this.invoke("file.diff", { workspaceId, path: relativePath });
  }
}

let cachedFileRpc: DaemonFileClient | null = null;

/**
 * Lazily resolves the files Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export function fileRpc(): DaemonFileClient {
  if (!cachedFileRpc) {
    cachedFileRpc = new DaemonFileClient(call);
  }
  return cachedFileRpc;
}
