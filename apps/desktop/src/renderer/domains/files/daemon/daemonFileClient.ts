import { type DaemonRequest, request } from "@renderer/rpc";
import { getErrorMessage } from "@shared/errors/getErrorMessage";

/**
 * File wire DTOs (desktop7 Phase 25). Owned by the Files Domain
 * Infrastructure; the daemon payload shapes are the transport contract.
 */

export type DaemonFileEntry = {
  path: string;
  name: string;
  isDir: boolean;
  isIgnored: boolean;
  size: number;
  mode: number;
  modifiedAt: string;
};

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
  files: DaemonFileEntry[];
  isFresh?: boolean;
};

export type FileSearchResult = {
  path: string;
  score: number;
  highlightedPathIndexes: number[];
  isDirectory?: boolean;
};

export type FileListBatchResponse = {
  results: Array<{
    request: {
      relativePath: string;
      recursive: boolean;
    };
    files: DaemonFileEntry[];
    isFresh?: boolean;
    error?: string;
  }>;
};

export type FileReadResponse = {
  content: string;
};

export type FileWriteResponse = {
  ok: true;
  written: number;
};

export type FileMutationOkResponse = {
  ok: true;
};

export type FileDiffResponse = {
  oldContent: string;
  newContent: string;
};

/** Normalizes daemon file-entry paths so directories always keep a trailing slash. */
function normalizeDaemonFileEntries(files: DaemonFileEntry[]): DaemonFileEntry[] {
  return files.map((entry) => {
    const trimmedPath = entry.path.replace(/\\/g, "/").replace(/\/+$/, "");
    return { ...entry, path: entry.isDir ? `${trimmedPath}/` : trimmedPath };
  });
}

/** File namespace methods for the daemon RPC client. Inputs and results are trusted as typed. */
export class DaemonFileClient {
  constructor(private readonly invoke: DaemonRequest) {}

  async listFiles({
    workspaceId,
    relativePath = "",
    recursive = true,
    includeFreshness = false,
  }: FileListInput): Promise<FileListResponse> {
    const params = { workspaceId, path: relativePath, recursive };
    // With freshness the daemon answers a snapshot; without it, the bare list.
    if (includeFreshness) {
      const snapshot = await this.invoke<FileListResponse>("file.list", { ...params, includeFreshness: true });
      return { files: normalizeDaemonFileEntries(snapshot.files), isFresh: snapshot.isFresh };
    }
    return { files: normalizeDaemonFileEntries(await this.invoke<DaemonFileEntry[]>("file.list", params)) };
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

  readFile({ workspaceId, relativePath }: FileReadInput): Promise<FileReadResponse> {
    return this.invoke("file.read", { workspaceId, path: relativePath });
  }

  async writeFile({ workspaceId, relativePath, content }: FileWriteInput): Promise<FileWriteResponse> {
    const written = await this.invoke<number>("file.write", { workspaceId, path: relativePath, content });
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

  readDiff({ workspaceId, relativePath }: FileReadInput): Promise<FileDiffResponse> {
    return this.invoke("file.diff", { workspaceId, path: relativePath });
  }
}

let cachedFileRpc: DaemonFileClient | null = null;

/**
 * Lazily resolves the files Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export async function getFileRpc(): Promise<DaemonFileClient> {
  if (!cachedFileRpc) {
    cachedFileRpc = new DaemonFileClient(request);
  }
  return cachedFileRpc;
}
