import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { emitFileEntryChange } from "./entryChanges";

/**
 * Writes to the entries of a workspace's file tree. Open tabs of a renamed or
 * deleted entry follow the emitted change. Only `saveFile` replaces what
 * exists: creating and moving fail on a taken name, copying picks a free one.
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

/** Replaces the content of a file. */
export async function saveFile(workspaceId: string, path: string, content: string): Promise<void> {
  await daemonClient.call("file.write", { workspaceId, path, content });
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
