/**
 * What happened to the entries of a workspace's file tree. Other Domains that
 * show files (a diff of a file) follow these without the file tree knowing
 * them; File sessions are updated by the same flows that emit.
 */
export type FileEntryChange =
  | { kind: "renamed"; workspaceId: string; fromPath: string; toPath: string }
  | { kind: "deleted"; workspaceId: string; path: string; isDirectory: boolean };

type Listener = (change: FileEntryChange) => void;

const listeners = new Set<Listener>();

export function subscribeFileEntryChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitFileEntryChange(change: FileEntryChange): void {
  for (const listener of [...listeners]) listener(change);
}
