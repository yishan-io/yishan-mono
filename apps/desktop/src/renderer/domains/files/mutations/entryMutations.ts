import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { emitFileEntryChange } from "../fileEntryEvents";

/**
 * Writes to the entries of a workspace's file tree. Open tabs of a renamed or
 * deleted entry follow the emitted change. None of these replaces an existing
 * entry: creating and moving fail, copying picks a free name.
 */

export type EntryPayload = { name: string; contentBase64: string };

/** A workspace's directory; "" is its root. */
type Destination = { worktreePath: string; path: string };

function absoluteDirectory({ worktreePath, path }: Destination): string {
  return path ? `${worktreePath}/${path}` : worktreePath;
}

export async function createFile(workspaceId: string, path: string, content = ""): Promise<void> {
  await daemonClient.call("file.write", { workspaceId, path, content, isNew: true });
}

export async function createFolder(workspaceId: string, path: string): Promise<void> {
  await daemonClient.call("file.mkdir", { workspaceId, path });
}

/** Renames or moves a file or directory. */
export async function moveEntry(workspaceId: string, fromPath: string, toPath: string): Promise<void> {
  await daemonClient.call("file.move", { workspaceId, fromPath, toPath });
  emitFileEntryChange({ kind: "renamed", workspaceId, fromPath, toPath });
}

/** Deletes a file, or a directory with everything in it. */
export async function deleteEntry(workspaceId: string, path: string): Promise<void> {
  await daemonClient.call("file.delete", { workspaceId, path, recursive: true });
  emitFileEntryChange({ kind: "deleted", workspaceId, path });
}

/** Copies files and directories into the workspace; returns where they ended up, as absolute paths. */
export async function copyEntries(sourcePaths: string[], destination: Destination): Promise<string[]> {
  const result = await getDesktopHostBridge().files.copy({
    sourcePaths,
    destinationDirectory: absoluteDirectory(destination),
  });

  if (!result.ok) throw new Error(result.error);
  return result.copiedPaths;
}

/** Writes files held in memory (a pasted screenshot) into the workspace; returns their absolute paths. */
export async function writePayloads(payloads: EntryPayload[], destination: Destination): Promise<string[]> {
  const writtenPaths: string[] = [];
  for (const { name, contentBase64 } of payloads) {
    const result = await getDesktopHostBridge().files.writeBase64({
      absolutePath: `${absoluteDirectory(destination)}/${name}`,
      contentBase64,
    });
    if (!result.ok) throw new Error(result.error);
    writtenPaths.push(result.writtenPath);
  }
  return writtenPaths;
}
