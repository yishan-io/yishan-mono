import { daemonClient } from "@renderer/transport/daemon";
import { isFileNotFoundError } from "@shared/errors/getErrorMessage";
import { type FileSession, fileSessionStore } from "../state/fileSessionStore";
import { isExcalidrawFile } from "../state/fileTypes";
import { startPathSessionSync } from "./pathSessionSync";

/** A larger file would make the editor unresponsive. */
const MAX_OPEN_BYTES = 2 * 1024 * 1024;

/** Reads one session's file from disk; a modified session keeps its edits, a missing file marks it deleted. */
async function readFile(session: FileSession): Promise<void> {
  const { key, workspaceId, path } = session;
  try {
    const response = await daemonClient.call("file.read", { workspaceId, path });
    const current = fileSessionStore.getState().sessions[key];
    if (!current) return;
    const isTooLarge =
      !current.isLoaded &&
      !isExcalidrawFile(current.path) &&
      new TextEncoder().encode(response.content).length > MAX_OPEN_BYTES;
    if (isTooLarge) fileSessionStore.getState().setUnsupported(key, "size");
    else fileSessionStore.getState().applyDisk(key, { content: response.content, deleted: false });
  } catch (error) {
    if (isFileNotFoundError(error)) fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });
    else if (!session.isLoaded) console.error("Failed to load workspace file", error);
  }
}

/** Keeps file sessions in step with the disk, the file tree and the workspace list. */
export function startFileSessionSync(): () => void {
  return startPathSessionSync(fileSessionStore, {
    read: readFile,
    canRead: (session) => session.view === "file" && !session.unsupported,
    isUnread: (session) => !session.isLoaded,
  });
}
